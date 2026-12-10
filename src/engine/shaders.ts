import * as THREE from 'three';
import type { QuadCorners, SceneImageEntry, StudioConfig } from '../config/studioConfig';

export const sharedSketchStepUniform = { value: 0 };

export function applyLayerToneShader(material: THREE.MeshBasicMaterial, imageCfg?: SceneImageEntry): void {
  const brightness = imageCfg?.brightness ?? 1.0;
  const shadowLift = imageCfg?.shadowLift ?? 0.0;
  material.customProgramCacheKey = () => 'layer-tone-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBrightness = { value: brightness };
    shader.uniforms.uShadowLift = { value: shadowLift };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uBrightness;
        uniform float uShadowLift;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (abs(uShadowLift) > 0.0001) {
          float gammaExp = pow(2.0, -uShadowLift);
          diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(gammaExp));
        }
        diffuseColor.rgb *= uBrightness;`
      );
  };
}

export function applyVideoLetterboxShader(material: THREE.MeshBasicMaterial): void {
  material.customProgramCacheKey = () => 'video-letterbox-mask-v1';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        if (vMapUv.x < 0.0 || vMapUv.x > 1.0 || vMapUv.y < 0.0 || vMapUv.y > 1.0) {
          diffuseColor = vec4(0.0, 0.0, 0.0, 1.0);
        } else {
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          #ifdef DECODE_VIDEO_TEXTURE
            sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
          #endif
          diffuseColor *= sampledDiffuseColor;
        }
      #endif`
    );
  };
}

export function applySketchyEdgeShader(
  material: THREE.MeshBasicMaterial,
  planeSeed: number,
  imageCfg: SceneImageEntry,
  behavior: StudioConfig['behavior']
): { value: THREE.Vector2 } {
  const texSizeUniform = { value: new THREE.Vector2(1728, 864) };
  const brightness = imageCfg?.brightness ?? 1.0;
  const shadowLift = imageCfg?.shadowLift ?? 0.0;
  material.customProgramCacheKey = () => 'sketchy-edge-outline-v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSketchStep = sharedSketchStepUniform;
    shader.uniforms.uPlaneSeed = { value: planeSeed };
    shader.uniforms.uTexSize = texSizeUniform;
    shader.uniforms.uEnableOutline = { value: behavior.enableSketchyOutlines ? 1.0 : 0.0 };
    shader.uniforms.uEnablePaper = { value: behavior.enablePaperTexture ? 1.0 : 0.0 };
    shader.uniforms.uThinPx = { value: behavior.outlineThinPx };
    shader.uniforms.uThickPx = { value: behavior.outlineThickPx };
    shader.uniforms.uWobbleAmp = { value: behavior.outlineWobbleAmount };
    shader.uniforms.uPaperStrength = { value: behavior.paperGrainStrength };
    shader.uniforms.uBrightness = { value: brightness };
    shader.uniforms.uShadowLift = { value: shadowLift };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSketchStep;
        uniform float uPlaneSeed;
        uniform vec2 uTexSize;
        uniform float uEnableOutline;
        uniform float uEnablePaper;
        uniform float uThinPx;
        uniform float uThickPx;
        uniform float uWobbleAmp;
        uniform float uPaperStrength;
        uniform float uBrightness;
        uniform float uShadowLift;

        float sketchHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float sketchValueNoise(vec2 st) {
          vec2 i = floor(st);
          vec2 f = fract(st);
          float a = sketchHash21(i);
          float b = sketchHash21(i + vec2(1.0, 0.0));
          float c = sketchHash21(i + vec2(0.0, 1.0));
          float d = sketchHash21(i + vec2(1.0, 1.0));
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
        }

        float sampleSketchAlpha(sampler2D texMap, vec2 uv) {
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
          return texture2D(texMap, uv).a;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec2 texel = 1.0 / uTexSize;
          float stepId = floor(uSketchStep);
          float cycleIdx = mod(stepId, 4.0);
          float thickPhase = 1.0 - abs(cycleIdx - 2.0) * 0.5;
          float jitterSeed = cycleIdx * 13.73 + uPlaneSeed * 31.17;

          float nX = sketchValueNoise(vMapUv * vec2(85.0, 42.5) + vec2(jitterSeed, jitterSeed * 0.61)) * 2.0 - 1.0;
          float nY = sketchValueNoise(vMapUv * vec2(85.0, 42.5) + vec2(jitterSeed * 0.73 + 19.4, jitterSeed + 7.2)) * 2.0 - 1.0;
          float fineGrain = sketchValueNoise(vMapUv * vec2(220.0, 110.0) + vec2(jitterSeed * 1.9, 5.3));

          vec2 uvWobble = vec2(nX, nY) * texel * uWobbleAmp * uEnableOutline;
          vec2 edgeUv = clamp(vMapUv + uvWobble, 0.0, 1.0);

          vec4 baseSample = texture2D(map, vMapUv);
          vec4 edgeSample = texture2D(map, edgeUv);

          float baseRadius = mix(uThinPx, uThickPx, thickPhase) + (fineGrain - 0.5) * 0.45;
          vec2 rStep = texel * baseRadius;
          vec2 rHalf = texel * (baseRadius * 0.52);

          float maxOuter = 0.0;
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( rStep.x,  0.0)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2(-rStep.x,  0.0)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( 0.0,  rStep.y)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( 0.0, -rStep.y)));
          vec2 diag = rStep * 0.7071;
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( diag.x,  diag.y)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2(-diag.x,  diag.y)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( diag.x, -diag.y)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2(-diag.x, -diag.y)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( rHalf.x,  0.0)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2(-rHalf.x,  0.0)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( 0.0,  rHalf.y)));
          maxOuter = max(maxOuter, sampleSketchAlpha(map, edgeUv + vec2( 0.0, -rHalf.y)));

          vec2 rInner = texel * (0.75 + thickPhase * 0.35);
          float minInner = 1.0;
          minInner = min(minInner, sampleSketchAlpha(map, edgeUv + vec2( rInner.x,  0.0)));
          minInner = min(minInner, sampleSketchAlpha(map, edgeUv + vec2(-rInner.x,  0.0)));
          minInner = min(minInner, sampleSketchAlpha(map, edgeUv + vec2( 0.0,  rInner.y)));
          minInner = min(minInner, sampleSketchAlpha(map, edgeUv + vec2( 0.0, -rInner.y)));

          float outerStroke = smoothstep(0.18, 0.58, maxOuter) * (1.0 - smoothstep(0.35, 0.78, edgeSample.a));
          float innerStroke = smoothstep(0.25, 0.65, edgeSample.a) * (1.0 - smoothstep(0.35, 0.75, minInner));
          float inkMask = clamp(max(outerStroke, innerStroke * 0.85), 0.0, 1.0) * uEnableOutline;

          float edgeBand = clamp(max(inkMask, 1.0 - smoothstep(0.75, 0.99, minInner)), 0.0, 1.0) * uEnableOutline;
          vec4 sampledDiffuseColor = mix(baseSample, edgeSample, edgeBand);

          float paperTooth = sketchValueNoise(vMapUv * vec2(540.0, 270.0) + uPlaneSeed * 11.3);
          float paperFiberH = sketchValueNoise(vMapUv * vec2(160.0, 420.0) + uPlaneSeed * 23.7);
          float paperFiberV = sketchValueNoise(vMapUv * vec2(420.0, 160.0) + uPlaneSeed * 37.1);
          float paperGrain = ((paperTooth * 0.55 + paperFiberH * 0.225 + paperFiberV * 0.225) - 0.5) * uEnablePaper;
          sampledDiffuseColor.rgb *= (1.0 + vec3(paperGrain * uPaperStrength, paperGrain * uPaperStrength * 0.96, paperGrain * uPaperStrength * 0.82));

          if (abs(uShadowLift) > 0.0001) {
            float gammaExp = pow(2.0, -uShadowLift);
            sampledDiffuseColor.rgb = pow(max(sampledDiffuseColor.rgb, vec3(0.0)), vec3(gammaExp));
          }
          sampledDiffuseColor.rgb *= uBrightness;

          float inkAlpha = inkMask * (0.86 + 0.14 * fineGrain);
          vec3 sketchInkColor = vec3(0.005, 0.004, 0.004);
          sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sketchInkColor, inkAlpha);
          sampledDiffuseColor.a = max(sampledDiffuseColor.a, inkAlpha);

          #ifdef DECODE_VIDEO_TEXTURE
            sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
          #endif
          diffuseColor *= sampledDiffuseColor;
        #endif`
      );
  };
  return texSizeUniform;
}

export function syncTexSize(tex: THREE.Texture, uniform: { value: THREE.Vector2 } | null): void {
  const img = tex?.image as { width?: number; height?: number } | undefined;
  if (uniform && img?.width && img?.height) {
    uniform.value.set(img.width, img.height);
  }
}

export function computeFramedQuadPoints(
  corners: QuadCorners,
  planeW: number,
  planeH: number,
  planeZ: number,
  zOffset = 0.4
): [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const [tl, tr, bl, br] = corners;
  const hL = Math.max(0.0001, bl[1] - tl[1]);
  const hR = Math.max(0.0001, br[1] - tr[1]);
  const zFar = planeZ - zOffset;
  const minZ = zFar * 0.35;
  const dL = Math.max(minZ, hL >= hR ? zFar * (hR / hL) : zFar);
  const dR = Math.max(minZ, hL >= hR ? zFar : zFar * (hL / hR));

  const to3D = (pt: [number, number], d: number): THREE.Vector3 => {
    const xb = (pt[0] - 0.5) * planeW;
    const yb = (0.5 - pt[1]) * planeH;
    const scale = d / planeZ;
    return new THREE.Vector3(xb * scale, yb * scale, -d);
  };

  return [to3D(tl, dL), to3D(tr, dR), to3D(bl, dL), to3D(br, dR)];
}

export function createFramedQuadGeometry(
  corners: QuadCorners,
  imageAspect: number,
  planeW: number,
  planeH: number,
  planeZ: number,
  zOffset = 0.4
): THREE.PlaneGeometry {
  const [pTL, pTR, pBL, pBR] = computeFramedQuadPoints(corners, planeW, planeH, planeZ, zOffset);

  const frameW = (pTL.distanceTo(pTR) + pBL.distanceTo(pBR)) / 2;
  const frameH = (pTL.distanceTo(pBL) + pTR.distanceTo(pBR)) / 2;
  const frameAspect = frameW / Math.max(0.0001, frameH);

  const geo = new THREE.PlaneGeometry(1, 1, 8, 8);
  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  const tmpTop = new THREE.Vector3();
  const tmpBot = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i++) {
    const u = uvAttr.getX(i);
    const v = uvAttr.getY(i);
    tmpTop.lerpVectors(pTL, pTR, u);
    tmpBot.lerpVectors(pBL, pBR, u);
    tmpPos.lerpVectors(tmpBot, tmpTop, v);
    posAttr.setXYZ(i, tmpPos.x, tmpPos.y, tmpPos.z);

    if (imageAspect) {
      if (frameAspect > imageAspect) {
        uvAttr.setXY(i, (u - 0.5) * (frameAspect / imageAspect) + 0.5, v);
      } else {
        uvAttr.setXY(i, u, (v - 0.5) * (imageAspect / frameAspect) + 0.5);
      }
    }
  }
  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
