import * as THREE from 'three';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  pickText,
  STUDIO_CONFIG,
  type LanguageCode,
  type LocalizedText,
  type QuadCorners,
  type SceneImageEntry,
  type StudioLabels
} from '../config/studioConfig';
import { BeachAudioController, type BeachDuckMode } from '../audio/beachAudio';
import {
  applyLayerToneShader,
  applySketchyEdgeShader,
  applyVideoLetterboxShader,
  createFramedQuadGeometry,
  sharedSketchStepUniform,
  syncTexSize
} from './shaders';
import type { CornerDragState, CornerEditorController, StudioView } from './cornerEditor';

interface AlphaMask {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

interface VideoEntry {
  cfg: (typeof STUDIO_CONFIG.computerVideos)[number];
  videoEl: HTMLVideoElement;
  videoTex: THREE.VideoTexture;
  mesh: THREE.Mesh;
  aspectRatio: number;
  hasVideoFrameCallback: boolean;
  hasNewFrame: boolean;
  lastMediaTime: number;
  lastUploadedTime: number;
  frameCallbackId: number;
}

interface PopupCacheEntry {
  x: number;
  y: number;
  el: HTMLElement;
}

function resolveAssetUrl(url: string): string {
  if (!url || !url.startsWith('/') || url.startsWith('//')) return url;
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${url.slice(1)}`;
}

function readInitialLanguage(): LanguageCode {
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_LANGUAGE;
}

export function initStudioApp(): void {
  const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required DOM element: #${id}`);
    return el as T;
  };

  // --- UI Animation Triggers & Static Asset Bindings ---
  const appShellEl = byId('app-shell');
  appShellEl.dataset.btnTrigger = STUDIO_CONFIG.uiAnimations.buttonTrigger;
  appShellEl.dataset.idleStyle = STUDIO_CONFIG.uiAnimations.idleStyle;
  appShellEl.dataset.popupAnim = STUDIO_CONFIG.uiAnimations.enablePopupPopIn ? 'on' : 'off';
  appShellEl.dataset.modalAnim = STUDIO_CONFIG.uiAnimations.enableModalPopIn ? 'on' : 'off';

  const aboutAvatarImg = byId<HTMLImageElement>('about-me-avatar-img');
  aboutAvatarImg.referrerPolicy = 'no-referrer';
  aboutAvatarImg.onerror = () => {
    aboutAvatarImg.classList.add('hidden');
  };
  aboutAvatarImg.onload = () => {
    aboutAvatarImg.classList.remove('hidden');
  };
  aboutAvatarImg.src = resolveAssetUrl(STUDIO_CONFIG.aboutMe.avatarImage);

  // --- Application State ---
  const appState: {
    language: LanguageCode;
    currentView: StudioView;
    isAboutMeOpen: boolean;
    galleryDetailIndex: number | null;
    isStoriesOpen: boolean;
    isComputerDescCollapsed: boolean;
    activeStoryIndex: number;
    activeStoryImageIndex: number;
    activeComputerVideoIndex: number;
    isVideoMuted: boolean;
    videoLevels: number[];
    hover: { door: boolean; desk: boolean; chill: boolean; gallery: boolean };
  } = {
    language: readInitialLanguage(),
    currentView: 'DOOR',
    isAboutMeOpen: false,
    galleryDetailIndex: null,
    isStoriesOpen: false,
    isComputerDescCollapsed: false,
    activeStoryIndex: 0,
    activeStoryImageIndex: 0,
    activeComputerVideoIndex: 0,
    isVideoMuted: STUDIO_CONFIG.behavior.startMuted,
    videoLevels: STUDIO_CONFIG.computerVideos.map((v) => v.defaultSliderLevel),
    hover: { door: false, desk: false, chill: false, gallery: false }
  };

  const t = (text: LocalizedText): string => pickText(text, appState.language);
  const lbl = <K extends keyof StudioLabels>(key: K): string =>
    pickText(STUDIO_CONFIG.labels[key], appState.language);

  const beachAudio = new BeachAudioController();
  const beachBtnEl = byId<HTMLButtonElement>('beach-audio-btn');
  const langBtnEs = byId<HTMLButtonElement>('lang-btn-es');
  const langBtnEn = byId<HTMLButtonElement>('lang-btn-en');

  function syncBeachAudioUI(): void {
    const { enabled } = beachAudio.getState();
    byId('icon-beach-on').classList.toggle('hidden', !enabled);
    byId('icon-beach-off').classList.toggle('hidden', enabled);
    byId('beach-audio-label').textContent = enabled ? lbl('beachOn') : lbl('beachOff');
    beachBtnEl.setAttribute('aria-pressed', String(enabled));
    beachBtnEl.classList.toggle('is-muted', !enabled);
    beachBtnEl.title = enabled ? lbl('beachTitleOn') : lbl('beachTitleOff');
  }

  beachAudio.subscribe(() => {
    syncBeachAudioUI();
  });
  beachBtnEl.addEventListener('click', () => {
    beachAudio.toggle();
  });
  beachAudio.armOnFirstGesture(beachBtnEl);

  const getActualVideoVolume = (videoIndex: number, sliderLevel: number): number => {
    const maxVol = STUDIO_CONFIG.computerVideos[videoIndex]?.maxActualVolume ?? 1.0;
    return Math.max(0, Math.min(1, (sliderLevel / 100) * maxVol));
  };

  // --- Status Banner Helper ---
  const statusBannerEl = byId('studio-status-banner');
  const statusTextEl = byId('studio-status-text');
  const statusRetryBtn = byId<HTMLButtonElement>('studio-status-retry');
  let statusRetryAction: (() => void) | null = null;
  let activeStatusKey: keyof StudioLabels | null = null;
  let pendingTexturesCount = 0;

  function setStatusBanner(
    labelKey: keyof StudioLabels | null,
    retryFn: (() => void) | null = null
  ): void {
    activeStatusKey = labelKey;
    if (!labelKey) {
      statusBannerEl.classList.add('hidden');
      statusRetryBtn.classList.add('hidden');
      statusRetryAction = null;
      return;
    }
    statusTextEl.textContent = lbl(labelKey);
    statusRetryAction = retryFn;
    statusRetryBtn.classList.toggle('hidden', typeof retryFn !== 'function');
    statusBannerEl.classList.remove('hidden');
  }

  statusRetryBtn.addEventListener('click', () => {
    if (typeof statusRetryAction === 'function') {
      const fn = statusRetryAction;
      fn();
    }
  });

  byId('webgl-retry-btn').addEventListener('click', () => {
    window.location.reload();
  });

  // --- Three.js Scene Setup (Layer 0: The Void) ---
  const container = byId('void-canvas-container');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#FDF3E8');
  scene.fog = new THREE.FogExp2('#FDF3E8', 0.0035);

  const safeWidth = Math.max(container.clientWidth || window.innerWidth || 1, 1);
  const safeHeight = Math.max(container.clientHeight || window.innerHeight || 1, 1);
  const camera = new THREE.PerspectiveCamera(
    STUDIO_CONFIG.behavior.cameraFov,
    safeWidth / safeHeight,
    0.1,
    1000
  );
  camera.position.set(0, 0, 0);
  camera.rotation.order = 'YXZ';

  const getPortraitBlend = (aspect: number): number =>
    aspect < 0.95 ? THREE.MathUtils.clamp((0.95 - aspect) / 0.4, 0, 1) : 0;

  function syncResponsiveCameraFov(): void {
    const aspect = Math.max(camera.aspect || 1, 0.35);
    const portraitBlend = getPortraitBlend(aspect);
    camera.fov = THREE.MathUtils.lerp(STUDIO_CONFIG.behavior.cameraFov, 64, portraitBlend);
    camera.updateProjectionMatrix();
  }
  syncResponsiveCameraFov();

  const isSoftwareGl = (() => {
    try {
      const probe = document.createElement('canvas');
      const gl =
        (probe.getContext('webgl2') as WebGL2RenderingContext | null) ||
        (probe.getContext('webgl') as WebGLRenderingContext | null);
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  })();

  let renderer: THREE.WebGLRenderer | null = null;
  let isWebGLAvailable = false;
  let sceneDirty = true;
  const markSceneDirty = (): void => {
    sceneDirty = true;
  };

  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance'
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(safeWidth, safeHeight);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.5;
    container.appendChild(renderer.domElement);
    isWebGLAvailable = true;

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      byId('webgl-fallback-text').textContent = lbl('webglContextLost');
      byId('webgl-fallback').classList.remove('hidden');
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      byId('webgl-fallback').classList.add('hidden');
      markSceneDirty();
      renderer?.render(scene, camera);
    });
  } catch {
    byId('webgl-fallback-text').textContent = lbl('webglUnavailable');
    byId('webgl-fallback').classList.remove('hidden');
  }

  const renderScene = (): void => {
    if (isWebGLAvailable && renderer) {
      renderer.render(scene, camera);
      sceneDirty = false;
    }
  };

  // Ambient & Directional Lights
  scene.add(new THREE.AmbientLight(0xffffff, 0.4));
  const dirLight = new THREE.DirectionalLight(0xfde491, 0.4);
  dirLight.position.set(20, 100, 60);
  scene.add(dirLight);

  // CORS-Safe Texture Loader Helper with Visible Loading & Error Recovery
  function loadStudioTexture(
    entry: SceneImageEntry,
    onLoaded?: ((tex: THREE.Texture) => void) | null,
    extraConfig: { clamp?: boolean } = {}
  ): THREE.Texture {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    const applyMeta = (tex: THREE.Texture): void => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      if (extraConfig.clamp) {
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
      }
    };

    const markLoadStart = (): void => {
      pendingTexturesCount += 1;
      if (pendingTexturesCount === 1) {
        setStatusBanner('loadingArtwork');
      }
    };
    const markLoadDone = (): void => {
      pendingTexturesCount = Math.max(0, pendingTexturesCount - 1);
      if (pendingTexturesCount === 0 && !statusRetryAction) {
        setStatusBanner(null);
      }
    };

    const srcUrl = resolveAssetUrl(entry.src);
    const fallbackUrl = entry.fallback ? resolveAssetUrl(entry.fallback) : undefined;
    let texture!: THREE.Texture;
    const startLoad = (): void => {
      markLoadStart();
      texture = loader.load(
        srcUrl,
        (tex) => {
          applyMeta(tex);
          markLoadDone();
          if (onLoaded) onLoaded(tex);
          renderScene();
        },
        undefined,
        () => {
          if (fallbackUrl && fallbackUrl !== srcUrl) {
            loader.load(
              fallbackUrl,
              (tex) => {
                applyMeta(tex);
                if (texture) {
                  texture.image = tex.image;
                  texture.needsUpdate = true;
                }
                markLoadDone();
                if (onLoaded) onLoaded(tex);
                renderScene();
              },
              undefined,
              () => {
                markLoadDone();
                setStatusBanner('artworkLoadFailed', () => {
                  setStatusBanner('retryingArtwork');
                  startLoad();
                });
              }
            );
          } else {
            markLoadDone();
            setStatusBanner('artworkLoadFailed', () => {
              setStatusBanner('retryingArtwork');
              startLoad();
            });
          }
        }
      );
      applyMeta(texture);
    };
    startLoad();
    return texture;
  }

  // --- 1. DOOR BASE PLANE ---
  const maxTiltY = STUDIO_CONFIG.behavior.cameraTiltSideToSide;
  const maxTiltX = STUDIO_CONFIG.behavior.cameraTiltUpDown;
  const doorPlaneMat = new THREE.MeshBasicMaterial({
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: true,
    toneMapped: STUDIO_CONFIG.sceneImages.doorBase.toneMapped ?? true,
    fog: false
  });
  applyLayerToneShader(doorPlaneMat, STUDIO_CONFIG.sceneImages.doorBase);
  const doorPlaneMesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 90), doorPlaneMat);
  doorPlaneMesh.name = 'door-base-plane';
  doorPlaneMesh.position.set(0, -7.5, -40);
  scene.add(doorPlaneMesh);

  let loadedDoorImgAspect = 2;
  function updateDoorPlaneCover(tex?: THREE.Texture): void {
    const img = tex?.image as { width?: number; height?: number } | undefined;
    if (img && img.width && img.height) {
      loadedDoorImgAspect = img.width / img.height;
    }
    const targetShiftY = -7.5;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const viewAspect = Math.max(camera.aspect || 1.78, 0.5);
    let reqMaxAbsX = 0;
    let reqMaxY = 0;
    let reqMinY = 0;
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const rayDir = new THREE.Vector3();

    for (const tx of [-maxTiltX, maxTiltX]) {
      for (const ty of [-maxTiltY, maxTiltY]) {
        euler.set(tx, ty, 0, 'YXZ');
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            rayDir.set(sx * tanHalfFov * viewAspect, sy * tanHalfFov, -1).applyEuler(euler);
            if (rayDir.z < -0.001) {
              const t = -40 / rayDir.z;
              reqMaxAbsX = Math.max(reqMaxAbsX, Math.abs(rayDir.x * t));
              reqMaxY = Math.max(reqMaxY, rayDir.y * t);
              reqMinY = Math.min(reqMinY, rayDir.y * t);
            }
          }
        }
      }
    }
    const buffer = 1.05;
    const neededHalfW = reqMaxAbsX * buffer;
    const neededHalfH = Math.max(45, reqMaxY * buffer - targetShiftY, targetShiftY - reqMinY * buffer);
    const scaleY = Math.max(neededHalfH / 45, neededHalfW / (45 * loadedDoorImgAspect), 1.0);
    doorPlaneMesh.position.set(0, targetShiftY, -40);
    doorPlaneMesh.scale.set((90 * loadedDoorImgAspect * scaleY) / 180, scaleY, 1);
  }
  doorPlaneMat.map = loadStudioTexture(STUDIO_CONFIG.sceneImages.doorBase, updateDoorPlaneCover);
  doorPlaneMat.needsUpdate = true;
  updateDoorPlaneCover();

  // --- 2. MAIN BASE GROUP (Room + Sketchy Desk/Chill/Gallery + Loop GIF) ---
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-layer-group';
  roomGroup.visible = false;
  scene.add(roomGroup);

  const roomBaseMat = new THREE.MeshBasicMaterial({
    map: loadStudioTexture(STUDIO_CONFIG.sceneImages.roomBase),
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: true,
    toneMapped: STUDIO_CONFIG.sceneImages.roomBase.toneMapped ?? true,
    fog: false
  });
  applyLayerToneShader(roomBaseMat, STUDIO_CONFIG.sceneImages.roomBase);
  const basePlaneMesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 90), roomBaseMat);
  basePlaneMesh.position.set(0, 0, -40);
  roomGroup.add(basePlaneMesh);

  const loopTextures = STUDIO_CONFIG.sceneImages.loopFrames.map((src) =>
    loadStudioTexture({ src, fallback: STUDIO_CONFIG.sceneImages.loopFallbackGif })
  );
  const loopPlaneMat = new THREE.MeshBasicMaterial({
    map: loopTextures[0],
    transparent: true,
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: false,
    fog: false
  });
  const loopPlaneMesh = new THREE.Mesh(new THREE.PlaneGeometry(12.375, 22.0), loopPlaneMat);
  loopPlaneMesh.position.set(13.0, 1.5, -38.6);
  loopPlaneMesh.renderOrder = 2;
  roomGroup.add(loopPlaneMesh);
  loopPlaneMesh.visible = false;

  const fgDist = 38;
  const fgScale = fgDist / 40;
  const createSketchyRoomPlane = (imageCfg: SceneImageEntry, seed: number, name: string): THREE.Mesh => {
    let texSizeUniform: { value: THREE.Vector2 } | null = null;
    const tex = loadStudioTexture(imageCfg, (loaded) => syncTexSize(loaded, texSizeUniform));
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: false,
      toneMapped: imageCfg.toneMapped ?? true,
      fog: false
    });
    texSizeUniform = applySketchyEdgeShader(mat, seed, imageCfg, STUDIO_CONFIG.behavior);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(180 * fgScale, 90 * fgScale), mat);
    mesh.name = name;
    mesh.position.set(0, 0, -fgDist);
    mesh.renderOrder = 5;
    roomGroup.add(mesh);
    return mesh;
  };

  createSketchyRoomPlane(STUDIO_CONFIG.sceneImages.galleryLayer, 3.0, 'gallery-plane');
  const fgPlaneMesh = createSketchyRoomPlane(STUDIO_CONFIG.sceneImages.deskLayer, 1.0, 'desk-plane');
  createSketchyRoomPlane(STUDIO_CONFIG.sceneImages.chillLayer, 2.0, 'chill-plane');

  // Cached Alpha Masks for Accurate Silhouette Hover Detection
  const alphaMasks: Record<'desk' | 'chill' | 'gallery', AlphaMask | null> = {
    desk: null,
    chill: null,
    gallery: null
  };
  function cacheAlphaMask(entry: SceneImageEntry, key: 'desk' | 'chill' | 'gallery'): void {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let triedFallback = false;
    img.onload = () => {
      const w = img.naturalWidth || img.width || 1728;
      const h = img.naturalHeight || img.height || 864;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      try {
        alphaMasks[key] = { data: ctx.getImageData(0, 0, w, h).data, width: w, height: h };
      } catch {
        alphaMasks[key] = null;
      }
    };
    const srcUrl = resolveAssetUrl(entry.src);
    const fallbackUrl = entry.fallback ? resolveAssetUrl(entry.fallback) : undefined;
    img.onerror = () => {
      if (!triedFallback && fallbackUrl) {
        triedFallback = true;
        img.src = fallbackUrl;
      }
    };
    img.src = srcUrl;
  }
  cacheAlphaMask(STUDIO_CONFIG.sceneImages.deskLayer, 'desk');
  cacheAlphaMask(STUDIO_CONFIG.sceneImages.chillLayer, 'chill');
  cacheAlphaMask(STUDIO_CONFIG.sceneImages.galleryLayer, 'gallery');

  const isAlphaHit = (mask: AlphaMask | null, u: number, v: number): boolean => {
    if (!mask?.data) return true;
    const { data, width, height } = mask;
    const px = Math.max(0, Math.min(width - 1, Math.floor(u * width)));
    const py = Math.max(0, Math.min(height - 1, Math.floor((1 - v) * height)));
    return data[(py * width + px) * 4 + 3] > 20;
  };

  // --- 3. COMPUTER BASE GROUP (Laptop + Videos) ---
  const COMPUTER_Z = 60;
  const COMPUTER_PLANE_W = 180;
  const COMPUTER_PLANE_H = 90;

  const computerGroup = new THREE.Group();
  computerGroup.visible = false;
  scene.add(computerGroup);

  const computerPlaneMat = new THREE.MeshBasicMaterial({
    map: loadStudioTexture(STUDIO_CONFIG.sceneImages.computerBase),
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: true,
    toneMapped: STUDIO_CONFIG.sceneImages.computerBase.toneMapped ?? true,
    fog: false
  });
  applyLayerToneShader(computerPlaneMat, STUDIO_CONFIG.sceneImages.computerBase);
  const computerPlaneMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(COMPUTER_PLANE_W, COMPUTER_PLANE_H),
    computerPlaneMat
  );
  computerPlaneMesh.position.set(0, 0, -COMPUTER_Z);
  computerGroup.add(computerPlaneMesh);

  const liveComputerCorners: QuadCorners = STUDIO_CONFIG.computerScreenCorners.map((pt) => [
    pt[0],
    pt[1]
  ]) as QuadCorners;
  const liveGalleryCorners: QuadCorners[] = STUDIO_CONFIG.galleryArtworks.map(
    (art) => art.frameCorners.map((pt) => [pt[0], pt[1]]) as QuadCorners
  );

  const videoStage = byId('video-stage');
  const videoEntries: VideoEntry[] = STUDIO_CONFIG.computerVideos.map((cfg, idx) => {
    const videoEl = document.createElement('video');
    videoEl.src = resolveAssetUrl(cfg.src);
    videoEl.crossOrigin = 'anonymous';
    videoEl.loop = true;
    videoEl.muted = appState.isVideoMuted;
    videoEl.playsInline = true;
    videoEl.preload = 'metadata';
    videoEl.volume = getActualVideoVolume(idx, appState.videoLevels[idx]);
    videoStage.appendChild(videoEl);

    const videoTex = new THREE.VideoTexture(videoEl);
    videoTex.colorSpace = THREE.SRGBColorSpace;
    videoTex.minFilter = THREE.LinearFilter;
    videoTex.magFilter = THREE.LinearFilter;

    const videoMat = new THREE.MeshBasicMaterial({
      map: videoTex,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
      fog: false
    });
    applyVideoLetterboxShader(videoMat);

    const mesh = new THREE.Mesh(
      createFramedQuadGeometry(
        liveComputerCorners,
        16 / 9,
        COMPUTER_PLANE_W,
        COMPUTER_PLANE_H,
        COMPUTER_Z,
        0.3
      ),
      videoMat
    );
    mesh.visible = idx === 0;
    computerGroup.add(mesh);

    const hasVideoFrameCallback = 'requestVideoFrameCallback' in videoEl;
    const entry: VideoEntry = {
      cfg,
      videoEl,
      videoTex,
      mesh,
      aspectRatio: 16 / 9,
      hasVideoFrameCallback,
      hasNewFrame: false,
      lastMediaTime: -1,
      lastUploadedTime: -1,
      frameCallbackId: 0
    };

    videoEl.addEventListener('loadedmetadata', () => {
      if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        const naturalAspect = videoEl.videoWidth / videoEl.videoHeight;
        if (Math.abs(naturalAspect - entry.aspectRatio) > 0.001) {
          entry.aspectRatio = naturalAspect;
          updateComputerScreenGeometry();
          markSceneDirty();
        }
      }
    });

    if (hasVideoFrameCallback) {
      const onVideoFrame = (_now: number, metadata?: VideoFrameCallbackMetadata): void => {
        const mediaTime = metadata?.mediaTime ?? videoEl.currentTime;
        if (mediaTime !== entry.lastMediaTime) {
          entry.lastMediaTime = mediaTime;
          entry.hasNewFrame = true;
          if (appState.currentView === 'COMPUTER' && appState.activeComputerVideoIndex === idx) {
            markSceneDirty();
          }
        }
        entry.frameCallbackId = videoEl.requestVideoFrameCallback(onVideoFrame);
      };
      entry.frameCallbackId = videoEl.requestVideoFrameCallback(onVideoFrame);
    }

    return entry;
  });

  function updateComputerScreenGeometry(): void {
    videoEntries.forEach((entry) => {
      const prevGeo = entry.mesh.geometry;
      entry.mesh.geometry = createFramedQuadGeometry(
        liveComputerCorners,
        entry.aspectRatio,
        COMPUTER_PLANE_W,
        COMPUTER_PLANE_H,
        COMPUTER_Z,
        0.3
      );
      prevGeo?.dispose();
    });
  }

  // --- 4. GALLERY BASE GROUP ---
  const GALLERY_Z = 56;
  const GALLERY_PLANE_W = 180;
  const GALLERY_PLANE_H = 90;

  const galleryGroup = new THREE.Group();
  galleryGroup.visible = false;
  scene.add(galleryGroup);

  const galleryBaseMat = new THREE.MeshBasicMaterial({
    map: loadStudioTexture(STUDIO_CONFIG.sceneImages.galleryBase),
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: true,
    toneMapped: STUDIO_CONFIG.sceneImages.galleryBase.toneMapped ?? true,
    fog: false
  });
  applyLayerToneShader(galleryBaseMat, STUDIO_CONFIG.sceneImages.galleryBase);
  const galleryBaseMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(GALLERY_PLANE_W, GALLERY_PLANE_H),
    galleryBaseMat
  );
  galleryBaseMesh.position.set(0, 0, -GALLERY_Z);
  galleryGroup.add(galleryBaseMesh);

  const galleryPlaneMeshes = STUDIO_CONFIG.galleryArtworks.map((art, index) => {
    const tex = loadStudioTexture({ src: art.imageSrc, fallback: art.fallbackSrc }, null, {
      clamp: true
    });
    const mesh = new THREE.Mesh(
      createFramedQuadGeometry(
        liveGalleryCorners[index],
        art.aspectRatio,
        GALLERY_PLANE_W,
        GALLERY_PLANE_H,
        GALLERY_Z,
        0.4
      ),
      new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.FrontSide,
        depthTest: true,
        depthWrite: false,
        transparent: art.transparent,
        fog: false
      })
    );
    mesh.userData.galleryIndex = index;
    galleryGroup.add(mesh);
    return mesh;
  });

  function updateGalleryArtworkGeometry(index: number): void {
    const art = STUDIO_CONFIG.galleryArtworks[index];
    const mesh = galleryPlaneMeshes[index];
    if (!art || !mesh) return;
    const prevGeo = mesh.geometry;
    mesh.geometry = createFramedQuadGeometry(
      liveGalleryCorners[index],
      art.aspectRatio,
      GALLERY_PLANE_W,
      GALLERY_PLANE_H,
      GALLERY_Z,
      0.4
    );
    prevGeo?.dispose();
  }

  // --- 5. NARRATIVES BASE PLANE ---
  const aboutMeBaseMat = new THREE.MeshBasicMaterial({
    map: loadStudioTexture(STUDIO_CONFIG.sceneImages.narrativesBase),
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: true,
    toneMapped: STUDIO_CONFIG.sceneImages.narrativesBase.toneMapped ?? true,
    fog: false
  });
  applyLayerToneShader(aboutMeBaseMat, STUDIO_CONFIG.sceneImages.narrativesBase);
  const aboutMeBaseMesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 90), aboutMeBaseMat);
  aboutMeBaseMesh.position.set(0, 0, -(40 + 40 / 3));
  aboutMeBaseMesh.visible = false;
  scene.add(aboutMeBaseMesh);

  // --- DOM UI Controllers (Layer 2 & Layer 1) ---
  const DESK_CENTER_3D = new THREE.Vector3(-25.5, -4.0, -38);
  const CHILL_CENTER_3D = new THREE.Vector3(18.5, 3.0, -38);
  const GALLERY_CENTER_3D = new THREE.Vector3(-9.1, 9.2, -38);
  const tmpProjectedVec = new THREE.Vector3();
  const popupCache: Record<'desk' | 'chill' | 'gallery', PopupCacheEntry> = {
    desk: { x: -1, y: -1, el: byId('hover-desk') },
    chill: { x: -1, y: -1, el: byId('hover-chill') },
    gallery: { x: -1, y: -1, el: byId('hover-gallery') }
  };

  function projectPopupCenter(worldVec: THREE.Vector3, cacheEntry: PopupCacheEntry, force = false): void {
    tmpProjectedVec.copy(worldVec).project(camera);
    const nx = ((tmpProjectedVec.x + 1) / 2) * window.innerWidth;
    const ny = ((-tmpProjectedVec.y + 1) / 2) * window.innerHeight;
    if (force || Math.abs(nx - cacheEntry.x) >= 0.5 || Math.abs(ny - cacheEntry.y) >= 0.5) {
      cacheEntry.x = nx;
      cacheEntry.y = ny;
      cacheEntry.el.style.left = `${nx}px`;
      cacheEntry.el.style.top = `${ny}px`;
    }
  }

  function syncBeachDucking(): void {
    let duckMode: BeachDuckMode = 'none';
    if (appState.currentView === 'COMPUTER') {
      const activeEl = videoEntries[appState.activeComputerVideoIndex]?.videoEl;
      if (activeEl && !activeEl.paused && !activeEl.ended) {
        duckMode = appState.isVideoMuted ? 'gentle' : 'deep';
      }
    }
    beachAudio.setDuckMode(duckMode);
  }

  videoEntries.forEach((entry) => {
    entry.videoEl.addEventListener('play', syncBeachDucking);
    entry.videoEl.addEventListener('playing', syncBeachDucking);
    entry.videoEl.addEventListener('pause', syncBeachDucking);
    entry.videoEl.addEventListener('ended', syncBeachDucking);
  });

  function updateAudioUI(): void {
    const idx = appState.activeComputerVideoIndex;
    const level = appState.isVideoMuted ? 0 : appState.videoLevels[idx];
    byId<HTMLInputElement>('volume-slider').value = String(level);
    byId('volume-readout').textContent = `${level}%`;
    byId('icon-vol-off').classList.toggle('hidden', !appState.isVideoMuted);
    byId('icon-vol-on').classList.toggle('hidden', appState.isVideoMuted);
    const labelText = appState.isVideoMuted ? lbl('unmuteTrailer') : lbl('muteTrailer');
    byId('video-mute-label').textContent = labelText;
    byId('video-mute-btn').title = labelText;
  }

  function applyVideoLevel(rawLevel: number): void {
    const idx = appState.activeComputerVideoIndex;
    const clamped = Math.max(0, Math.min(100, Math.round(rawLevel)));
    appState.videoLevels[idx] = clamped;
    appState.isVideoMuted = clamped === 0;

    videoEntries.forEach((entry, i) => {
      entry.videoEl.volume = getActualVideoVolume(i, appState.videoLevels[i]);
      entry.videoEl.muted = appState.isVideoMuted;
    });
    updateAudioUI();
    syncBeachDucking();
  }

  function toggleVideoAudio(): void {
    const idx = appState.activeComputerVideoIndex;
    appState.isVideoMuted = !appState.isVideoMuted;
    if (!appState.isVideoMuted && appState.videoLevels[idx] === 0) {
      appState.videoLevels[idx] = STUDIO_CONFIG.computerVideos[idx].defaultSliderLevel;
    }
    videoEntries.forEach((entry, i) => {
      entry.videoEl.volume = getActualVideoVolume(i, appState.videoLevels[i]);
      entry.videoEl.muted = appState.isVideoMuted;
    });
    updateAudioUI();
    syncBeachDucking();
  }

  function renderComputerText(): void {
    const idx = appState.activeComputerVideoIndex;
    const activeCfg = STUDIO_CONFIG.computerVideos[idx];
    byId('computer-video-title').textContent = t(activeCfg.title);
    byId('computer-video-info').textContent = t(activeCfg.infoText);
    byId('video-counter').textContent = `${idx + 1} / ${STUDIO_CONFIG.computerVideos.length}`;
  }

  function renderComputerInfo(): void {
    const idx = appState.activeComputerVideoIndex;
    renderComputerText();

    videoEntries.forEach((entry, i) => {
      const isActive = i === idx && appState.currentView === 'COMPUTER';
      entry.mesh.visible = i === idx;
      if (isActive) {
        entry.videoEl.preload = 'auto';
        entry.videoEl.volume = getActualVideoVolume(i, appState.videoLevels[i]);
        entry.videoEl.muted = appState.isVideoMuted;
        if (entry.videoEl.readyState >= entry.videoEl.HAVE_CURRENT_DATA) {
          entry.hasNewFrame = true;
          entry.lastUploadedTime = -1;
          markSceneDirty();
        } else {
          setStatusBanner('loadingVideo');
        }
        const clearIfCurrent = (): void => {
          if (appState.currentView === 'COMPUTER' && appState.activeComputerVideoIndex === i) {
            setStatusBanner(null);
          }
        };
        entry.videoEl.oncanplay = clearIfCurrent;
        entry.videoEl.onplaying = clearIfCurrent;
        entry.videoEl.onwaiting = () => {
          if (appState.currentView === 'COMPUTER' && appState.activeComputerVideoIndex === i) {
            setStatusBanner('bufferingVideo');
          }
        };
        entry.videoEl.onerror = () => {
          if (appState.currentView === 'COMPUTER' && appState.activeComputerVideoIndex === i) {
            setStatusBanner('videoLoadFailed', () => {
              setStatusBanner('retryingVideo');
              entry.videoEl.load();
              entry.videoEl.play().catch(() => {});
            });
          }
        };
        entry.videoEl.play().catch(() => {
          if (appState.currentView === 'COMPUTER' && appState.activeComputerVideoIndex === i) {
            setStatusBanner('tapPlayVideo', () => {
              setStatusBanner(null);
              entry.videoEl.play().catch(() => {});
            });
          }
        });
      } else {
        entry.videoEl.pause();
      }
    });
    updateAudioUI();
    syncBeachDucking();
  }

  // --- Accessibility Helpers: Reduced Motion & Modal Focus Management ---
  const tilt = { x: 0, y: 0 };
  const targetTilt = { x: 0, y: 0 };
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let prefersReducedMotion = reducedMotionQuery.matches;
  reducedMotionQuery.addEventListener?.('change', (ev) => {
    prefersReducedMotion = ev.matches;
    if (prefersReducedMotion) {
      targetTilt.x = 0;
      targetTilt.y = 0;
    }
  });

  let activeModalEl: HTMLElement | null = null;
  let lastFocusedBeforeModal: HTMLElement | null = null;
  const getModalFocusables = (modalEl: HTMLElement): HTMLElement[] =>
    Array.from(
      modalEl.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.classList.contains('hidden') && el.offsetParent !== null);

  function syncModalFocus(modalEl: HTMLElement, shouldOpen: boolean, preferredFocusEl?: HTMLElement | null): void {
    if (shouldOpen) {
      if (activeModalEl !== modalEl) {
        lastFocusedBeforeModal =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        activeModalEl = modalEl;
        requestAnimationFrame(() => {
          const target = preferredFocusEl || getModalFocusables(modalEl)[0];
          target?.focus?.();
        });
      }
    } else if (activeModalEl === modalEl) {
      activeModalEl = null;
      const prev = lastFocusedBeforeModal;
      lastFocusedBeforeModal = null;
      if (prev && document.contains(prev)) prev.focus();
    }
  }

  let galleryImgFailed = false;

  function renderGalleryDetailText(): void {
    const idx = appState.galleryDetailIndex;
    if (idx === null) return;
    const item = STUDIO_CONFIG.galleryArtworks[idx];
    const title = t(item.title);
    byId<HTMLImageElement>('gallery-detail-img').alt = title;
    byId('gallery-detail-title').textContent = title;
    byId('gallery-detail-info').textContent = t(item.infoText);
    byId('gallery-detail-counter').textContent = `${idx + 1} / ${STUDIO_CONFIG.galleryArtworks.length}`;
    if (galleryImgFailed) {
      byId('gallery-img-status').textContent = lbl('galleryImageFailed');
    } else if (!byId('gallery-img-status').classList.contains('hidden')) {
      byId('gallery-img-status').textContent = lbl('loadingGalleryImage');
    }
  }

  function renderGalleryDetail(): void {
    const idx = appState.galleryDetailIndex;
    const modal = byId('gallery-detail-modal');
    if (idx === null || appState.currentView !== 'GALLERY') {
      modal.classList.add('hidden');
      syncModalFocus(modal, false);
      return;
    }
    const item = STUDIO_CONFIG.galleryArtworks[idx];
    const imgEl = byId<HTMLImageElement>('gallery-detail-img');
    const imgStatus = byId('gallery-img-status');
    galleryImgFailed = false;
    imgEl.classList.add('hidden');
    imgStatus.textContent = lbl('loadingGalleryImage');
    imgStatus.classList.remove('hidden');

    const primaryUrl = resolveAssetUrl(item.imageSrc);
    const fallbackUrl = item.fallbackSrc ? resolveAssetUrl(item.fallbackSrc) : '';
    let triedFallback = false;

    imgEl.onload = () => {
      galleryImgFailed = false;
      imgStatus.classList.add('hidden');
      imgEl.classList.remove('hidden');
    };
    imgEl.onerror = () => {
      if (!triedFallback && fallbackUrl && fallbackUrl !== primaryUrl) {
        triedFallback = true;
        imgEl.src = fallbackUrl;
      } else {
        galleryImgFailed = true;
        imgEl.classList.add('hidden');
        imgStatus.textContent = lbl('galleryImageFailed');
        imgStatus.classList.remove('hidden');
      }
    };
    imgEl.src = primaryUrl;
    renderGalleryDetailText();
    modal.classList.remove('hidden');
    syncModalFocus(modal, true, byId('gallery-detail-close-btn'));
  }

  const isMobileStoriesViewport = (): boolean => window.matchMedia('(max-width: 1024px)').matches;
  let lastStoriesMobileMode = isMobileStoriesViewport();

  const getStorySlideCount = (story: (typeof STUDIO_CONFIG.narrativeStories)[number]): number =>
    story.images.length + (isMobileStoriesViewport() ? 1 : 0);

  function renderStoriesViewerText(): void {
    const story = STUDIO_CONFIG.narrativeStories[appState.activeStoryIndex];
    if (!story) return;
    const title = t(story.title);
    const synopsis = t(story.synopsis);
    byId('story-title').textContent = title;
    byId('story-subheading').textContent = t(story.subheading);
    byId('story-synopsis').textContent = synopsis;

    const stage = byId('story-slide-stage');
    stage.querySelectorAll<HTMLElement>('[data-story-desc]').forEach((el) => {
      el.textContent = synopsis;
    });
    stage.querySelectorAll<HTMLElement>('[data-story-status]').forEach((el) => {
      const kind = el.dataset.storyStatus;
      if (kind === 'loading') el.textContent = lbl('loadingPage');
      else if (kind === 'failed') el.textContent = lbl('pageLoadFailed');
      else if (kind === 'empty') el.textContent = lbl('noStoryPages');
    });
    stage.querySelectorAll<HTMLImageElement>('img[data-slide-idx]').forEach((img) => {
      const slideNum = img.dataset.slideIdx || '1';
      const panelNum = img.dataset.panelIdx;
      img.alt = panelNum
        ? `${title} ${lbl('storyPanelWord')} ${slideNum}.${panelNum}`
        : `${title} ${lbl('storyPageWord')} ${slideNum}`;
    });
  }

  function renderStoriesViewer(): void {
    const modal = byId('stories-modal');
    const show = appState.isStoriesOpen && appState.currentView === 'ABOUT_ME';
    modal.classList.toggle('hidden', !show);
    byId('narratives-view-stories-wrap').classList.toggle('hidden', appState.isStoriesOpen);
    byId('narratives-return-wrap').classList.toggle('hidden', appState.isStoriesOpen);
    byId('fullscreen-wrap').classList.toggle(
      'hidden',
      appState.currentView === 'ABOUT_ME' && appState.isStoriesOpen
    );
    if (!show) {
      syncModalFocus(modal, false);
      return;
    }
    syncModalFocus(modal, true, byId('stories-close-btn'));

    lastStoriesMobileMode = isMobileStoriesViewport();
    const story = STUDIO_CONFIG.narrativeStories[appState.activeStoryIndex];
    const storyTitle = t(story.title);
    const slides = story.images;
    const hasMobileDescSlide = lastStoriesMobileMode;
    const totalSlides = slides.length + (hasMobileDescSlide ? 1 : 0);
    const safeImgIdx = totalSlides > 0 ? Math.min(appState.activeStoryImageIndex, totalSlides - 1) : 0;
    appState.activeStoryImageIndex = safeImgIdx;

    byId('story-counter').textContent = `${appState.activeStoryIndex + 1} / ${STUDIO_CONFIG.narrativeStories.length}`;
    byId('story-img-counter').textContent = totalSlides > 0 ? `${safeImgIdx + 1} / ${totalSlides}` : '0 / 0';
    byId<HTMLButtonElement>('story-img-prev-btn').disabled = totalSlides <= 1;
    byId<HTMLButtonElement>('story-img-next-btn').disabled = totalSlides <= 1;

    const stage = byId('story-slide-stage');
    stage.innerHTML = '';

    const createResilientStoryImg = (
      src: string,
      slideIdx: number,
      panelIdx?: number
    ): HTMLDivElement => {
      const wrap = document.createElement('div');
      wrap.className = 'story-collage-cell';
      const statusMsg = document.createElement('p');
      statusMsg.className = 'media-status-msg';
      statusMsg.dataset.storyStatus = 'loading';
      statusMsg.textContent = lbl('loadingPage');
      const img = document.createElement('img');
      img.className = 'story-single-img hidden';
      img.dataset.slideIdx = String(slideIdx + 1);
      if (typeof panelIdx === 'number') {
        img.dataset.panelIdx = String(panelIdx);
        img.alt = `${storyTitle} ${lbl('storyPanelWord')} ${slideIdx + 1}.${panelIdx}`;
      } else {
        img.alt = `${storyTitle} ${lbl('storyPageWord')} ${slideIdx + 1}`;
      }
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        statusMsg.dataset.storyStatus = 'loaded';
        statusMsg.classList.add('hidden');
        img.classList.remove('hidden');
      };
      img.onerror = () => {
        statusMsg.dataset.storyStatus = 'failed';
        statusMsg.textContent = lbl('pageLoadFailed');
      };
      img.src = resolveAssetUrl(src);
      wrap.appendChild(statusMsg);
      wrap.appendChild(img);
      return wrap;
    };

    if (hasMobileDescSlide && safeImgIdx === 0) {
      const descSlide = document.createElement('div');
      descSlide.className = 'story-mobile-desc-slide';
      const descText = document.createElement('p');
      descText.className = 'story-mobile-desc-text';
      descText.dataset.storyDesc = 'true';
      descSlide.appendChild(descText);
      stage.appendChild(descSlide);
    } else if (slides.length === 0) {
      const emptyMsg = document.createElement('p');
      emptyMsg.className = 'media-status-msg';
      emptyMsg.dataset.storyStatus = 'empty';
      emptyMsg.textContent = lbl('noStoryPages');
      stage.appendChild(emptyMsg);
    } else {
      const imageSlideIdx = hasMobileDescSlide ? safeImgIdx - 1 : safeImgIdx;
      const activeSlide = slides[imageSlideIdx];
      if (typeof activeSlide === 'string') {
        stage.appendChild(createResilientStoryImg(activeSlide, imageSlideIdx));
      } else {
        const grid = document.createElement('div');
        grid.className = 'story-collage-grid';
        const leftCell = createResilientStoryImg(activeSlide.left, imageSlideIdx, 1);
        const rightCol = document.createElement('div');
        rightCol.className = 'story-collage-right';
        [activeSlide.topRight, activeSlide.bottomRight].forEach((src, panelIdx) => {
          rightCol.appendChild(createResilientStoryImg(src, imageSlideIdx, panelIdx + 2));
        });
        grid.appendChild(leftCell);
        grid.appendChild(rightCol);
        stage.appendChild(grid);
      }
    }

    renderStoriesViewerText();
  }

  function clearHoverStates(): void {
    appState.hover = { door: false, desk: false, chill: false, gallery: false };
    byId('hover-door').classList.add('hidden');
    byId('hover-desk').classList.add('hidden');
    byId('hover-chill').classList.add('hidden');
    byId('hover-gallery').classList.add('hidden');
    if (renderer) renderer.domElement.style.cursor = 'default';
  }

  function getViewTiltLimits(view: StudioView): { maxTiltX: number; maxTiltY: number } {
    const aspect = Math.max(camera.aspect || 1, 0.35);
    const portraitBlend = getPortraitBlend(aspect);
    if (portraitBlend === 0 || view === 'DOOR') {
      return { maxTiltX, maxTiltY };
    }

    const planeDepth =
      view === 'COMPUTER'
        ? COMPUTER_Z
        : view === 'GALLERY'
          ? GALLERY_Z
          : view === 'ABOUT_ME'
            ? 40 + 40 / 3
            : 40;
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const halfHorizFov = Math.atan(tanHalfV * aspect);
    const halfVertFov = Math.atan(tanHalfV);
    const maxPlaneYaw = Math.atan((90 * 0.65) / planeDepth);
    const maxPlanePitch = Math.atan((45 * 0.65) / planeDepth);
    const portraitMaxY = Math.max(maxTiltY, maxPlaneYaw - halfHorizFov);
    const portraitMaxX = Math.min(maxTiltX, Math.max(0.03, (maxPlanePitch - halfVertFov) * 0.7));

    return {
      maxTiltX: THREE.MathUtils.lerp(maxTiltX, portraitMaxX, portraitBlend),
      maxTiltY: THREE.MathUtils.lerp(maxTiltY, portraitMaxY, portraitBlend)
    };
  }

  function getDefaultViewTilt(view: StudioView): { x: number; y: number } {
    const aspect = Math.max(camera.aspect || 1, 0.35);
    const portraitBlend = getPortraitBlend(aspect);
    if (portraitBlend === 0) return { x: 0, y: 0 };
    const { maxTiltY: viewMaxY } = getViewTiltLimits(view);
    if (view === 'COMPUTER') {
      return { x: 0, y: Math.min(viewMaxY, 0.34 * portraitBlend) };
    }
    if (view === 'GALLERY') {
      return { x: 0, y: Math.min(viewMaxY, 0.16 * portraitBlend) };
    }
    return { x: 0, y: 0 };
  }

  let cornerEditor: CornerEditorController | null = null;

  function setView(nextView: StudioView): void {
    appState.currentView = nextView;
    clearHoverStates();

    const isDoor = nextView === 'DOOR';
    const isRoom = nextView === 'ROOM';
    const isComp = nextView === 'COMPUTER';
    const isGallery = nextView === 'GALLERY';
    const isAboutMe = nextView === 'ABOUT_ME';

    doorPlaneMesh.visible = isDoor;
    roomGroup.visible = isRoom;
    computerGroup.visible = isComp;
    galleryGroup.visible = isGallery;
    aboutMeBaseMesh.visible = isAboutMe;

    byId('door-enter-wrap').classList.toggle('hidden', !isDoor);
    byId('door-about-wrap').classList.toggle('hidden', !isDoor);
    byId('room-quick-nav').classList.toggle('hidden', !isRoom);
    byId('room-exit-wrap').classList.toggle('hidden', !isRoom);
    byId('computer-audio-wrap').classList.toggle('hidden', !isComp);
    byId('computer-hud').classList.toggle('hidden', !isComp);
    byId('gallery-hud').classList.toggle('hidden', !isGallery);
    byId('narratives-hud').classList.toggle('hidden', !isAboutMe);
    byId('fullscreen-wrap').classList.toggle('in-room', isRoom);
    byId('studio-top-left-dock').classList.toggle('in-room', isRoom);

    if (getPortraitBlend(Math.max(camera.aspect || 1, 0.35)) > 0) {
      const initial = getDefaultViewTilt(nextView);
      targetTilt.x = initial.x;
      targetTilt.y = initial.y;
      tilt.x = initial.x;
      tilt.y = initial.y;
      camera.rotation.set(initial.x, initial.y, 0);
      markSceneDirty();
    }

    if (!isComp && pendingTexturesCount === 0) setStatusBanner(null);
    if (!isGallery) appState.galleryDetailIndex = null;
    if (!isAboutMe) appState.isStoriesOpen = false;
    if (isRoom) {
      videoEntries.forEach((entry) => {
        entry.videoEl.pause();
        if (entry.videoEl.preload !== 'auto') {
          entry.videoEl.preload = 'auto';
          if (entry.videoEl.readyState === 0) entry.videoEl.load();
        }
        if (entry.videoEl.readyState > 0) entry.videoEl.currentTime = 0;
      });
    } else if (isComp) {
      renderComputerInfo();
    } else {
      videoEntries.forEach((entry) => entry.videoEl.pause());
    }

    syncBeachDucking();
    renderGalleryDetail();
    renderStoriesViewer();
    cornerEditor?.syncCornerEditorUI();
    renderScene();
  }

  const galleryQuickNav = byId('gallery-quick-nav');
  function rebuildGalleryQuickNav(): void {
    galleryQuickNav.innerHTML = '';
    STUDIO_CONFIG.galleryArtworks.forEach((art, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-btn studio-btn-compact';
      btn.textContent = t(art.title);
      btn.addEventListener('click', () => {
        appState.galleryDetailIndex = idx;
        renderGalleryDetail();
      });
      galleryQuickNav.appendChild(btn);
    });
  }

  function syncComputerDescCollapseUI(): void {
    const collapsed = appState.isComputerDescCollapsed;
    byId('computer-desc-box').classList.toggle('is-collapsed', collapsed);
    const toggleBtn = byId<HTMLButtonElement>('computer-desc-toggle-btn');
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    const labelText = collapsed ? lbl('showNote') : lbl('hideNote');
    byId('computer-desc-toggle-label').textContent = labelText;
    toggleBtn.title = labelText;
  }

  byId('computer-desc-toggle-btn').addEventListener('click', () => {
    appState.isComputerDescCollapsed = !appState.isComputerDescCollapsed;
    syncComputerDescCollapseUI();
  });

  function applyLanguage(nextLang: LanguageCode): void {
    appState.language = nextLang;
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage access errors
    }

    document.documentElement.lang = nextLang;
    document.title = lbl('pageTitle');

    langBtnEs.classList.toggle('is-active', nextLang === 'es');
    langBtnEs.setAttribute('aria-pressed', String(nextLang === 'es'));
    langBtnEn.classList.toggle('is-active', nextLang === 'en');
    langBtnEn.setAttribute('aria-pressed', String(nextLang === 'en'));
    byId('lang-switcher').setAttribute('aria-label', lbl('languageSwitcherAria'));

    syncBeachAudioUI();
    syncComputerDescCollapseUI();

    byId('label-door-popup').textContent = lbl('doorPopup');
    byId('label-door-enter').textContent = lbl('doorPopup');
    byId('label-desk-popup').textContent = lbl('deskPopup');
    byId('label-chill-popup').textContent = lbl('chillPopup');
    byId('label-gallery-popup').textContent = lbl('galleryPopup');
    byId('room-nav-desk').textContent = lbl('deskPopup');
    byId('room-nav-gallery').textContent = lbl('galleryPopup');
    byId('room-nav-chill').textContent = lbl('chillPopup');
    byId('room-quick-nav').setAttribute('aria-label', lbl('studioZonesAria'));
    galleryQuickNav.setAttribute('aria-label', lbl('galleryNavAria'));

    byId('label-door-about').textContent = lbl('aboutMeButton');
    byId('door-about-btn').title = lbl('aboutMeButton');
    byId('label-room-exit').textContent = lbl('exitButton');
    byId('room-exit-btn').title = lbl('exitButton');
    byId('label-view-stories').textContent = lbl('viewStoriesButton');
    byId('narratives-view-stories-btn').title = lbl('viewStoriesButton');

    const returnText = lbl('returnToRoomButton');
    document.querySelectorAll('.label-return-room').forEach((el) => {
      el.textContent = returnText;
    });
    byId('computer-return-btn').title = returnText;
    byId('gallery-return-btn').title = returnText;
    byId('narratives-return-btn').title = returnText;

    const fsLabel = lbl('fullscreenAria');
    const fsBtn = byId('fullscreen-btn');
    fsBtn.title = fsLabel;
    fsBtn.setAttribute('aria-label', fsLabel);

    const lowerVol = lbl('lowerVolume');
    const raiseVol = lbl('raiseVolume');
    byId('vol-down-btn').title = lowerVol;
    byId('vol-down-btn').setAttribute('aria-label', lowerVol);
    byId('vol-up-btn').title = raiseVol;
    byId('vol-up-btn').setAttribute('aria-label', raiseVol);
    byId('volume-slider').setAttribute('aria-label', lbl('volumeSlider'));

    const prevVideo = lbl('previousVideo');
    const nextVideo = lbl('nextVideo');
    byId('prev-video-btn').title = prevVideo;
    byId('prev-video-btn').setAttribute('aria-label', prevVideo);
    byId('next-video-btn').title = nextVideo;
    byId('next-video-btn').setAttribute('aria-label', nextVideo);

    const prevImg = lbl('previousImage');
    const nextImg = lbl('nextImage');
    byId('gallery-prev-btn').title = prevImg;
    byId('gallery-prev-btn').setAttribute('aria-label', prevImg);
    byId('gallery-next-btn').title = nextImg;
    byId('gallery-next-btn').setAttribute('aria-label', nextImg);
    byId('story-img-prev-btn').title = prevImg;
    byId('story-img-prev-btn').setAttribute('aria-label', prevImg);
    byId('story-img-next-btn').title = nextImg;
    byId('story-img-next-btn').setAttribute('aria-label', nextImg);

    const prevStory = lbl('previousStory');
    const nextStory = lbl('nextStory');
    byId('story-prev-btn').title = prevStory;
    byId('story-prev-btn').setAttribute('aria-label', prevStory);
    byId('story-next-btn').title = nextStory;
    byId('story-next-btn').setAttribute('aria-label', nextStory);

    byId('about-me-heading').textContent = t(STUDIO_CONFIG.aboutMe.heading);
    byId('about-me-bio').textContent = t(STUDIO_CONFIG.aboutMe.bio);
    byId('about-me-email').textContent = t(STUDIO_CONFIG.aboutMe.email);

    const closeText = lbl('closeButton');
    ['about-me-close-btn', 'gallery-detail-close-btn', 'stories-close-btn'].forEach((id) => {
      const btn = byId(id);
      btn.title = closeText;
      btn.setAttribute('aria-label', closeText);
    });

    statusRetryBtn.textContent = lbl('retryButton');
    byId('webgl-retry-btn').textContent = lbl('reloadStudioButton');
    if (activeStatusKey) {
      statusTextEl.textContent = lbl(activeStatusKey);
    }
    if (!byId('webgl-fallback').classList.contains('hidden')) {
      byId('webgl-fallback-text').textContent = isWebGLAvailable
        ? lbl('webglContextLost')
        : lbl('webglUnavailable');
    }

    rebuildGalleryQuickNav();
    updateAudioUI();
    renderComputerText();
    if (appState.galleryDetailIndex !== null && appState.currentView === 'GALLERY') {
      renderGalleryDetailText();
    }
    if (appState.isStoriesOpen && appState.currentView === 'ABOUT_ME') {
      renderStoriesViewerText();
    }
  }

  langBtnEs.addEventListener('click', () => applyLanguage('es'));
  langBtnEn.addEventListener('click', () => applyLanguage('en'));

  // --- UI Button Event Listeners ---
  const aboutMeModalEl = byId('about-me-modal');
  byId('door-about-btn').addEventListener('click', () => {
    appState.isAboutMeOpen = true;
    aboutMeModalEl.classList.remove('hidden');
    syncModalFocus(aboutMeModalEl, true, byId('about-me-close-btn'));
  });
  const closeAboutMe = (): void => {
    appState.isAboutMeOpen = false;
    aboutMeModalEl.classList.add('hidden');
    syncModalFocus(aboutMeModalEl, false);
  };
  byId('about-me-close-btn').addEventListener('click', closeAboutMe);
  aboutMeModalEl.addEventListener('click', (e) => {
    if (e.target === aboutMeModalEl) closeAboutMe();
  });

  byId('door-enter-btn').addEventListener('click', () => setView('ROOM'));
  byId('room-nav-desk').addEventListener('click', () => setView('COMPUTER'));
  byId('room-nav-gallery').addEventListener('click', () => setView('GALLERY'));
  byId('room-nav-chill').addEventListener('click', () => setView('ABOUT_ME'));

  byId('room-exit-btn').addEventListener('click', () => {
    closeAboutMe();
    setView('DOOR');
  });

  byId('computer-return-btn').addEventListener('click', () => setView('ROOM'));
  byId('gallery-return-btn').addEventListener('click', () => setView('ROOM'));
  byId('narratives-return-btn').addEventListener('click', () => setView('ROOM'));

  byId('video-mute-btn').addEventListener('click', toggleVideoAudio);
  byId('vol-down-btn').addEventListener('click', () => {
    const idx = appState.activeComputerVideoIndex;
    const base = appState.isVideoMuted ? 0 : appState.videoLevels[idx];
    applyVideoLevel(base - STUDIO_CONFIG.computerVideos[idx].buttonStep);
  });
  byId('vol-up-btn').addEventListener('click', () => {
    const idx = appState.activeComputerVideoIndex;
    const base = appState.isVideoMuted ? 0 : appState.videoLevels[idx];
    applyVideoLevel(base + STUDIO_CONFIG.computerVideos[idx].buttonStep);
  });
  byId('volume-slider').addEventListener('input', (e) => {
    applyVideoLevel(parseInt((e.target as HTMLInputElement).value, 10));
  });

  const switchVideo = (dir: number): void => {
    const len = STUDIO_CONFIG.computerVideos.length;
    appState.activeComputerVideoIndex = (appState.activeComputerVideoIndex + dir + len) % len;
    renderComputerInfo();
  };
  byId('prev-video-btn').addEventListener('click', () => switchVideo(-1));
  byId('next-video-btn').addEventListener('click', () => switchVideo(1));

  const switchGallery = (dir: number): void => {
    if (appState.galleryDetailIndex === null) return;
    const len = STUDIO_CONFIG.galleryArtworks.length;
    appState.galleryDetailIndex = (appState.galleryDetailIndex + dir + len) % len;
    renderGalleryDetail();
  };
  byId('gallery-prev-btn').addEventListener('click', () => switchGallery(-1));
  byId('gallery-next-btn').addEventListener('click', () => switchGallery(1));
  byId('gallery-detail-close-btn').addEventListener('click', () => {
    appState.galleryDetailIndex = null;
    renderGalleryDetail();
  });
  byId('gallery-detail-modal').addEventListener('click', (e) => {
    if (e.target === byId('gallery-detail-modal') || e.target === byId('gallery-modal-layout')) {
      appState.galleryDetailIndex = null;
      renderGalleryDetail();
    }
  });

  byId('narratives-view-stories-btn').addEventListener('click', () => {
    appState.activeStoryIndex = 0;
    appState.activeStoryImageIndex = 0;
    appState.isStoriesOpen = true;
    renderStoriesViewer();
  });
  byId('stories-close-btn').addEventListener('click', () => {
    appState.isStoriesOpen = false;
    renderStoriesViewer();
  });
  byId('stories-modal').addEventListener('click', (e) => {
    if (e.target === byId('stories-modal')) {
      appState.isStoriesOpen = false;
      renderStoriesViewer();
    }
  });
  byId('story-img-prev-btn').addEventListener('click', () => {
    const len = getStorySlideCount(STUDIO_CONFIG.narrativeStories[appState.activeStoryIndex]);
    if (len > 1) {
      appState.activeStoryImageIndex = (appState.activeStoryImageIndex - 1 + len) % len;
      renderStoriesViewer();
    }
  });
  byId('story-img-next-btn').addEventListener('click', () => {
    const len = getStorySlideCount(STUDIO_CONFIG.narrativeStories[appState.activeStoryIndex]);
    if (len > 1) {
      appState.activeStoryImageIndex = (appState.activeStoryImageIndex + 1) % len;
      renderStoriesViewer();
    }
  });
  byId('story-prev-btn').addEventListener('click', () => {
    const len = STUDIO_CONFIG.narrativeStories.length;
    appState.activeStoryIndex = (appState.activeStoryIndex - 1 + len) % len;
    appState.activeStoryImageIndex = 0;
    renderStoriesViewer();
  });
  byId('story-next-btn').addEventListener('click', () => {
    const len = STUDIO_CONFIG.narrativeStories.length;
    appState.activeStoryIndex = (appState.activeStoryIndex + 1) % len;
    appState.activeStoryImageIndex = 0;
    renderStoriesViewer();
  });

  // Fullscreen Support
  function toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
  function syncFullscreenIcons(): void {
    const isFs = Boolean(document.fullscreenElement);
    byId('icon-maximize').classList.toggle('hidden', isFs);
    byId('icon-minimize').classList.toggle('hidden', !isFs);
  }
  byId('fullscreen-btn').addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', syncFullscreenIcons);

  // Keyboard Shortcuts & Modal Focus Trap
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && activeModalEl && !activeModalEl.classList.contains('hidden')) {
      const focusables = getModalFocusables(activeModalEl);
      if (focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        } else if (!activeModalEl.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
    const targetTag = (e.target as HTMLElement | null)?.tagName;
    if (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) return;
    if (e.code === 'KeyF') {
      e.preventDefault();
      toggleFullscreen();
      return;
    }
    if (e.key === 'Escape') {
      if (appState.isAboutMeOpen) closeAboutMe();
      if (appState.galleryDetailIndex !== null) {
        appState.galleryDetailIndex = null;
        renderGalleryDetail();
      }
      if (appState.isStoriesOpen) {
        appState.isStoriesOpen = false;
        renderStoriesViewer();
      }
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const dir = e.key === 'ArrowLeft' ? -1 : 1;
      if (appState.galleryDetailIndex !== null) switchGallery(dir);
      else if (appState.currentView === 'COMPUTER') switchVideo(dir);
    }
  });

  // --- Pointer Tilt, Swipe Panning, Raycasting & Clicks ---
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2(-999, -999);
  let isDragging = false;
  let activePointerId: number | null = null;
  let activePointerType = 'mouse';
  let dragStart = { x: 0, y: 0 };
  let dragTravelPx = 0;
  const DRAG_CLICK_THRESHOLD_PX = 8;
  const domEl: HTMLElement = renderer ? renderer.domElement : container;

  // --- Code-Only Dev Corner Transform Editor (Dynamically imported only when enabled) ---
  const isCornerEditorOn = Boolean(STUDIO_CONFIG.behavior.enableCornerEditor);
  let cornerDragState: CornerDragState | null = null;
  let hoveredHandleMesh: THREE.Mesh | null = null;
  let suppressNextClick = false;
  let suppressClickTimer = 0;

  if (isCornerEditorOn) {
    void import('./cornerEditor').then(({ createCornerEditor }) => {
      cornerEditor = createCornerEditor({
        config: STUDIO_CONFIG,
        getCurrentView: () => appState.currentView,
        getGalleryDetailIndex: () => appState.galleryDetailIndex,
        galleryGroup,
        computerGroup,
        liveGalleryCorners,
        liveComputerCorners,
        galleryPlaneW: GALLERY_PLANE_W,
        galleryPlaneH: GALLERY_PLANE_H,
        galleryZ: GALLERY_Z,
        computerPlaneW: COMPUTER_PLANE_W,
        computerPlaneH: COMPUTER_PLANE_H,
        computerZ: COMPUTER_Z,
        updateGalleryArtworkGeometry,
        updateComputerScreenGeometry,
        getDragState: () => cornerDragState,
        getHoveredHandleMesh: () => hoveredHandleMesh,
        markSceneDirty
      });
    });
  }

  const getEditorUVOnPlane = (normVec: THREE.Vector2, targetPlane: THREE.Object3D) => {
    raycaster.setFromCamera(normVec, camera);
    const hits = raycaster.intersectObject(targetPlane, false);
    if (!hits[0]?.uv) return null;
    return {
      x: THREE.MathUtils.clamp(hits[0].uv.x, 0, 1),
      y: THREE.MathUtils.clamp(1 - hits[0].uv.y, 0, 1)
    };
  };

  const round4 = (val: number): number => Number(val.toFixed(4));

  domEl.addEventListener('pointermove', (e) => {
    const rect = domEl.getBoundingClientRect();
    const normX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const normY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    mouse.set(normX, normY);

    if (cornerDragState) {
      const targetPlane = cornerDragState.view === 'GALLERY' ? galleryBaseMesh : computerPlaneMesh;
      const uvPt = getEditorUVOnPlane(mouse, targetPlane);
      if (uvPt) {
        const corners =
          cornerDragState.view === 'GALLERY'
            ? liveGalleryCorners[cornerDragState.targetIndex]
            : liveComputerCorners;

        if (cornerDragState.mode === 'corner' && typeof cornerDragState.cornerIndex === 'number') {
          corners[cornerDragState.cornerIndex] = [round4(uvPt.x), round4(uvPt.y)];
        } else if (
          cornerDragState.mode === 'move' &&
          cornerDragState.startUV &&
          cornerDragState.startCorners
        ) {
          const rawDx = uvPt.x - cornerDragState.startUV.x;
          const rawDy = uvPt.y - cornerDragState.startUV.y;
          let minDx = -1;
          let maxDx = 1;
          let minDy = -1;
          let maxDy = 1;
          cornerDragState.startCorners.forEach(([cx, cy]) => {
            minDx = Math.max(minDx, -cx);
            maxDx = Math.min(maxDx, 1 - cx);
            minDy = Math.max(minDy, -cy);
            maxDy = Math.min(maxDy, 1 - cy);
          });
          const dx = THREE.MathUtils.clamp(rawDx, minDx, maxDx);
          const dy = THREE.MathUtils.clamp(rawDy, minDy, maxDy);
          cornerDragState.startCorners.forEach(([cx, cy], cIdx) => {
            corners[cIdx] = [round4(cx + dx), round4(cy + dy)];
          });
        }

        if (cornerDragState.view === 'GALLERY') {
          updateGalleryArtworkGeometry(cornerDragState.targetIndex);
        } else {
          updateComputerScreenGeometry();
        }
        cornerEditor?.refreshAllOverlays();
        cornerEditor?.renderDevBoxContent();
      }
      domEl.style.cursor = 'grabbing';
      return;
    }

    const viewLimits = getViewTiltLimits(appState.currentView);
    const isMousePointer = e.pointerType === 'mouse';

    if (isDragging && (activePointerId === null || e.pointerId === activePointerId)) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      dragTravelPx += Math.hypot(dx, dy);
      dragStart = { x: e.clientX, y: e.clientY };

      if (!isMousePointer) {
        const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        const horizSpanRad = 2 * Math.atan(tanHalfV * Math.max(camera.aspect || 1, 0.35));
        const radPerPx = (horizSpanRad / Math.max(rect.width, 1)) * 1.3;
        targetTilt.y = THREE.MathUtils.clamp(
          targetTilt.y + dx * radPerPx,
          -viewLimits.maxTiltY,
          viewLimits.maxTiltY
        );
        targetTilt.x = THREE.MathUtils.clamp(
          targetTilt.x + dy * radPerPx,
          -viewLimits.maxTiltX,
          viewLimits.maxTiltX
        );
      } else if (!prefersReducedMotion) {
        targetTilt.y = THREE.MathUtils.clamp(
          targetTilt.y - dx * 0.002,
          -viewLimits.maxTiltY,
          viewLimits.maxTiltY
        );
        targetTilt.x = THREE.MathUtils.clamp(
          targetTilt.x - dy * 0.002,
          -viewLimits.maxTiltX,
          viewLimits.maxTiltX
        );
      }
      markSceneDirty();
    } else if (prefersReducedMotion) {
      if (isMousePointer && (targetTilt.x !== 0 || targetTilt.y !== 0)) {
        targetTilt.x = 0;
        targetTilt.y = 0;
        markSceneDirty();
      }
    } else if (isMousePointer) {
      targetTilt.y = -normX * viewLimits.maxTiltY;
      targetTilt.x = normY * viewLimits.maxTiltX;
      markSceneDirty();
    }

    if (!isMousePointer) return;

    if (appState.currentView === 'DOOR') {
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObject(doorPlaneMesh, false);
      const overDoor = Boolean(hits[0]?.uv && hits[0].uv.x >= 0.22 && hits[0].uv.x <= 0.75);
      if (overDoor !== appState.hover.door) {
        appState.hover.door = overDoor;
        byId('hover-door').classList.toggle('hidden', !overDoor);
        domEl.style.cursor = overDoor ? 'pointer' : 'default';
      }
    } else if (appState.currentView === 'ROOM') {
      raycaster.setFromCamera(mouse, camera);
      const hitRoom = raycaster.intersectObject(fgPlaneMesh, false);
      const uv = hitRoom[0]?.uv;

      const overDesk = Boolean(
        uv &&
          uv.x >= 0.165 &&
          uv.x <= 0.455 &&
          uv.y >= 0.165 &&
          uv.y <= 0.59 &&
          isAlphaHit(alphaMasks.desk, uv.x, uv.y)
      );
      if (overDesk !== appState.hover.desk) {
        appState.hover.desk = overDesk;
        popupCache.desk.el.classList.toggle('hidden', !overDesk);
        if (overDesk) projectPopupCenter(DESK_CENTER_3D, popupCache.desk, true);
      }

      const overChill = Boolean(
        uv &&
          uv.x >= 0.52 &&
          uv.x <= 0.83 &&
          uv.y >= 0.21 &&
          uv.y <= 0.72 &&
          isAlphaHit(alphaMasks.chill, uv.x, uv.y)
      );
      if (overChill !== appState.hover.chill) {
        appState.hover.chill = overChill;
        popupCache.chill.el.classList.toggle('hidden', !overChill);
        if (overChill) projectPopupCenter(CHILL_CENTER_3D, popupCache.chill, true);
      }

      const overGallery = Boolean(
        uv &&
          uv.x >= 0.41 &&
          uv.x <= 0.49 &&
          uv.y >= 0.54 &&
          uv.y <= 0.67 &&
          isAlphaHit(alphaMasks.gallery, uv.x, uv.y)
      );
      if (overGallery !== appState.hover.gallery) {
        appState.hover.gallery = overGallery;
        popupCache.gallery.el.classList.toggle('hidden', !overGallery);
        if (overGallery) projectPopupCenter(GALLERY_CENTER_3D, popupCache.gallery, true);
      }

      domEl.style.cursor = overDesk || overChill || overGallery ? 'pointer' : 'default';
    } else if (appState.currentView === 'GALLERY') {
      if (cornerEditor && appState.galleryDetailIndex === null) {
        raycaster.setFromCamera(mouse, camera);
        const hHits = raycaster.intersectObjects(cornerEditor.galleryHandleMeshes, false);
        const nextHover = (hHits[0]?.object as THREE.Mesh | undefined) || null;
        if (nextHover !== hoveredHandleMesh) {
          hoveredHandleMesh = nextHover;
          cornerEditor.refreshAllOverlays();
        }
        if (nextHover) {
          domEl.style.cursor = 'grab';
        } else {
          const artHits = raycaster.intersectObjects(galleryPlaneMeshes, false);
          domEl.style.cursor = artHits.length > 0 ? 'move' : 'default';
        }
      } else if (appState.galleryDetailIndex !== null) {
        domEl.style.cursor = 'default';
      } else {
        raycaster.setFromCamera(mouse, camera);
        const hits = raycaster.intersectObjects(galleryPlaneMeshes, false);
        domEl.style.cursor = hits.length > 0 ? 'pointer' : 'default';
      }
    } else if (appState.currentView === 'COMPUTER') {
      if (cornerEditor) {
        raycaster.setFromCamera(mouse, camera);
        const hHits = raycaster.intersectObjects(cornerEditor.computerHandleMeshes, false);
        const nextHover = (hHits[0]?.object as THREE.Mesh | undefined) || null;
        if (nextHover !== hoveredHandleMesh) {
          hoveredHandleMesh = nextHover;
          cornerEditor.refreshAllOverlays();
        }
        if (nextHover) {
          domEl.style.cursor = 'grab';
        } else {
          const activeMesh = videoEntries[appState.activeComputerVideoIndex]?.mesh;
          const vHits = activeMesh ? raycaster.intersectObject(activeMesh, false) : [];
          domEl.style.cursor = vHits.length > 0 ? 'move' : 'default';
        }
      } else {
        domEl.style.cursor = 'default';
      }
    }
  });

  domEl.addEventListener('pointerleave', () => {
    clearHoverStates();
    if (hoveredHandleMesh) {
      hoveredHandleMesh = null;
      cornerEditor?.refreshAllOverlays();
    }
  });

  domEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const rect = domEl.getBoundingClientRect();
    const downMouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    if (
      cornerEditor &&
      ((appState.currentView === 'GALLERY' && appState.galleryDetailIndex === null) ||
        appState.currentView === 'COMPUTER')
    ) {
      raycaster.setFromCamera(downMouse, camera);
      const handles =
        appState.currentView === 'GALLERY'
          ? cornerEditor.galleryHandleMeshes
          : cornerEditor.computerHandleMeshes;
      const hHits = raycaster.intersectObjects(handles, false);

      if (hHits.length > 0) {
        const { view, targetIndex, cornerIndex } = hHits[0].object.userData as {
          view: 'GALLERY' | 'COMPUTER';
          targetIndex: number;
          cornerIndex: number;
        };
        if (view === 'GALLERY') cornerEditor.setSelectedGallery(targetIndex);
        cornerDragState = { mode: 'corner', view, targetIndex, cornerIndex };
        domEl.style.cursor = 'grabbing';
        cornerEditor.refreshAllOverlays();
        return;
      }

      if (appState.currentView === 'GALLERY') {
        const artHits = raycaster.intersectObjects(galleryPlaneMeshes, false);
        if (artHits.length > 0 && typeof artHits[0].object.userData.galleryIndex === 'number') {
          const targetIndex = artHits[0].object.userData.galleryIndex as number;
          cornerEditor.setSelectedGallery(targetIndex);
          const startUV = getEditorUVOnPlane(downMouse, galleryBaseMesh);
          if (startUV) {
            cornerDragState = {
              mode: 'move',
              view: 'GALLERY',
              targetIndex,
              startUV,
              startCorners: liveGalleryCorners[targetIndex].map((pt) => [pt[0], pt[1]]) as QuadCorners
            };
            domEl.style.cursor = 'grabbing';
            return;
          }
        }
      } else if (appState.currentView === 'COMPUTER') {
        const activeMesh = videoEntries[appState.activeComputerVideoIndex]?.mesh;
        const vHits = activeMesh ? raycaster.intersectObject(activeMesh, false) : [];
        if (vHits.length > 0) {
          const startUV = getEditorUVOnPlane(downMouse, computerPlaneMesh);
          if (startUV) {
            cornerDragState = {
              mode: 'move',
              view: 'COMPUTER',
              targetIndex: 0,
              startUV,
              startCorners: liveComputerCorners.map((pt) => [pt[0], pt[1]]) as QuadCorners
            };
            domEl.style.cursor = 'grabbing';
            return;
          }
        }
      }
    }

    isDragging = true;
    activePointerId = e.pointerId;
    activePointerType = e.pointerType || 'mouse';
    dragStart = { x: e.clientX, y: e.clientY };
    dragTravelPx = 0;
    suppressNextClick = false;
  });

  const handlePointerRelease = (e: PointerEvent): void => {
    if (isDragging && (activePointerId === null || e.pointerId === activePointerId)) {
      if (dragTravelPx > DRAG_CLICK_THRESHOLD_PX) {
        suppressNextClick = true;
        clearTimeout(suppressClickTimer);
        suppressClickTimer = window.setTimeout(() => {
          suppressNextClick = false;
        }, 80);
      }
      isDragging = false;
      activePointerId = null;
    }
    if (cornerDragState) {
      const { view, targetIndex } = cornerDragState;
      const label =
        view === 'COMPUTER'
          ? 'Computer Screen'
          : t(STUDIO_CONFIG.galleryArtworks[targetIndex]?.title) || `Gallery #${targetIndex + 1}`;
      cornerDragState = null;
      suppressNextClick = true;
      domEl.style.cursor = 'default';
      cornerEditor?.refreshAllOverlays();
      cornerEditor?.renderDevBoxContent();
      cornerEditor?.logCurrentBlock(label);
    }
  };

  window.addEventListener('pointerup', handlePointerRelease);
  window.addEventListener('pointercancel', handlePointerRelease);
  domEl.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

  domEl.addEventListener('click', (e) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      clearTimeout(suppressClickTimer);
      return;
    }
    const rect = domEl.getBoundingClientRect();
    const clickMouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    if (appState.currentView === 'DOOR') {
      let clickedDoor = appState.hover.door;
      if (!clickedDoor) {
        raycaster.setFromCamera(clickMouse, camera);
        const hits = raycaster.intersectObject(doorPlaneMesh, false);
        clickedDoor = Boolean(hits[0]?.uv && hits[0].uv.x >= 0.22 && hits[0].uv.x <= 0.75);
      }
      if (clickedDoor) setView('ROOM');
      return;
    }

    if (appState.currentView === 'ROOM') {
      let clickedDesk = appState.hover.desk;
      let clickedGallery = appState.hover.gallery;
      let clickedChill = appState.hover.chill;

      if (!clickedDesk && !clickedGallery && !clickedChill) {
        raycaster.setFromCamera(clickMouse, camera);
        const hits = raycaster.intersectObject(fgPlaneMesh, false);
        const uv = hits[0]?.uv;
        if (uv) {
          clickedDesk =
            uv.x >= 0.165 &&
            uv.x <= 0.455 &&
            uv.y >= 0.165 &&
            uv.y <= 0.59 &&
            isAlphaHit(alphaMasks.desk, uv.x, uv.y);
          clickedGallery =
            uv.x >= 0.41 &&
            uv.x <= 0.49 &&
            uv.y >= 0.54 &&
            uv.y <= 0.67 &&
            isAlphaHit(alphaMasks.gallery, uv.x, uv.y);
          clickedChill =
            uv.x >= 0.52 &&
            uv.x <= 0.83 &&
            uv.y >= 0.21 &&
            uv.y <= 0.72 &&
            isAlphaHit(alphaMasks.chill, uv.x, uv.y);
        }
      }

      if (clickedDesk) {
        setView('COMPUTER');
        return;
      }
      if (clickedGallery) {
        setView('GALLERY');
        return;
      }
      if (clickedChill) {
        setView('ABOUT_ME');
        return;
      }
      return;
    }

    if (isCornerEditorOn) return;

    if (appState.currentView === 'GALLERY' && appState.galleryDetailIndex === null) {
      raycaster.setFromCamera(clickMouse, camera);
      const hits = raycaster.intersectObjects(galleryPlaneMeshes, false);
      if (hits.length > 0 && typeof hits[0].object.userData.galleryIndex === 'number') {
        appState.galleryDetailIndex = hits[0].object.userData.galleryIndex as number;
        domEl.style.cursor = 'default';
        renderGalleryDetail();
      }
    }
  });

  // --- Render Loop ---
  let animationFrameId = 0;
  const loopStartTime = performance.now();
  let currentLoopFrame = 0;
  let sketchFrameCounter = 0;
  const loopDurations = STUDIO_CONFIG.behavior.loopFrameDurationsMs;
  const loopTotalMs = loopDurations.reduce((a, b) => a + b, 0);

  function animate(): void {
    animationFrameId = requestAnimationFrame(animate);
    if (document.hidden) return;

    const hasOpenModal =
      appState.isAboutMeOpen || appState.galleryDetailIndex !== null || appState.isStoriesOpen;
    if (hasOpenModal && !sceneDirty) return;

    camera.position.set(0, 0, 0);

    if (prefersReducedMotion && activePointerType === 'mouse' && !isDragging) {
      if (tilt.x !== 0 || tilt.y !== 0) {
        tilt.x = 0;
        tilt.y = 0;
        camera.rotation.set(0, 0, 0);
        markSceneDirty();
      }
    } else {
      const dx = Math.abs(targetTilt.x - tilt.x);
      const dy = Math.abs(targetTilt.y - tilt.y);
      if (dx > 1e-4 || dy > 1e-4) {
        const lerpFactor = prefersReducedMotion ? 1 : STUDIO_CONFIG.behavior.cameraSmoothness;
        tilt.x = THREE.MathUtils.lerp(tilt.x, targetTilt.x, lerpFactor);
        tilt.y = THREE.MathUtils.lerp(tilt.y, targetTilt.y, lerpFactor);
        camera.rotation.set(tilt.x, tilt.y, 0);
        markSceneDirty();
      } else if (tilt.x !== targetTilt.x || tilt.y !== targetTilt.y) {
        tilt.x = targetTilt.x;
        tilt.y = targetTilt.y;
        camera.rotation.set(tilt.x, tilt.y, 0);
        markSceneDirty();
      }
    }

    if (appState.currentView === 'COMPUTER') {
      const activeEntry = videoEntries[appState.activeComputerVideoIndex];
      if (activeEntry && activeEntry.videoEl.readyState >= activeEntry.videoEl.HAVE_CURRENT_DATA) {
        if (activeEntry.hasVideoFrameCallback) {
          if (activeEntry.hasNewFrame) {
            activeEntry.hasNewFrame = false;
            activeEntry.videoTex.needsUpdate = true;
            markSceneDirty();
          }
        } else if (
          !activeEntry.videoEl.paused &&
          activeEntry.videoEl.currentTime !== activeEntry.lastUploadedTime
        ) {
          activeEntry.lastUploadedTime = activeEntry.videoEl.currentTime;
          activeEntry.videoTex.needsUpdate = true;
          markSceneDirty();
        }
      }
    }

    if (appState.currentView === 'ROOM') {
      if (prefersReducedMotion) {
        if (sharedSketchStepUniform.value !== 0) {
          sharedSketchStepUniform.value = 0;
          markSceneDirty();
        }
      } else {
        sketchFrameCounter += 1;
        const nextSketchStep = Math.floor(
          sketchFrameCounter / Math.max(1, STUDIO_CONFIG.behavior.outlineChangeEveryFrames)
        );
        if (nextSketchStep !== sharedSketchStepUniform.value) {
          sharedSketchStepUniform.value = nextSketchStep;
          markSceneDirty();
        }
      }

      if (loopPlaneMesh.visible && loopTextures.length === 4) {
        const elapsed = (performance.now() - loopStartTime) % loopTotalMs;
        let acc = 0;
        let frameIdx = 3;
        for (let i = 0; i < 4; i++) {
          acc += loopDurations[i];
          if (elapsed < acc) {
            frameIdx = i;
            break;
          }
        }
        if (currentLoopFrame !== frameIdx && loopTextures[frameIdx]) {
          currentLoopFrame = frameIdx;
          loopPlaneMat.map = loopTextures[frameIdx];
          loopPlaneMat.needsUpdate = true;
          markSceneDirty();
        }
      }

      if (appState.hover.desk) projectPopupCenter(DESK_CENTER_3D, popupCache.desk);
      if (appState.hover.chill) projectPopupCenter(CHILL_CENTER_3D, popupCache.chill);
      if (appState.hover.gallery) projectPopupCenter(GALLERY_CENTER_3D, popupCache.gallery);
    }

    if (sceneDirty) {
      renderScene();
    }
  }

  document.addEventListener('visibilitychange', () => {
    beachAudio.setTabHidden(document.hidden);
    if (!document.hidden) markSceneDirty();
  });

  window.addEventListener('resize', () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h || !isWebGLAvailable || !renderer) return;
    camera.aspect = w / h;
    syncResponsiveCameraFov();
    renderer.setSize(w, h);
    updateDoorPlaneCover();
    const { maxTiltX: limX, maxTiltY: limY } = getViewTiltLimits(appState.currentView);
    targetTilt.x = THREE.MathUtils.clamp(targetTilt.x, -limX, limX);
    targetTilt.y = THREE.MathUtils.clamp(targetTilt.y, -limY, limY);
    tilt.x = THREE.MathUtils.clamp(tilt.x, -limX, limX);
    tilt.y = THREE.MathUtils.clamp(tilt.y, -limY, limY);
    camera.rotation.set(tilt.x, tilt.y, 0);
    renderScene();
    const mobileStoriesNow = isMobileStoriesViewport();
    if (mobileStoriesNow !== lastStoriesMobileMode) {
      if (appState.isStoriesOpen && appState.currentView === 'ABOUT_ME') {
        appState.activeStoryImageIndex = mobileStoriesNow
          ? appState.activeStoryImageIndex + 1
          : Math.max(0, appState.activeStoryImageIndex - 1);
        renderStoriesViewer();
      } else {
        lastStoriesMobileMode = mobileStoriesNow;
      }
    }
  });

  // Spatialgineers Memory Cleanup Rule: Deep traversal .dispose()
  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(animationFrameId);
    beachAudio.dispose();
    videoEntries.forEach((entry) => {
      if (entry.frameCallbackId !== 0 && 'cancelVideoFrameCallback' in entry.videoEl) {
        entry.videoEl.cancelVideoFrameCallback(entry.frameCallbackId);
        entry.frameCallbackId = 0;
      }
      entry.videoEl.pause();
      entry.videoEl.src = '';
      entry.videoTex.dispose();
    });
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          const basic = m as THREE.MeshBasicMaterial;
          if (basic.map) basic.map.dispose();
          m.dispose();
        });
      }
    });
    if (renderer) renderer.dispose();
  });

  // Initialize Language & Opening View
  applyLanguage(appState.language);
  setView('DOOR');
  if (isWebGLAvailable) animate();
}
