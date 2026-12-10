import * as THREE from 'three';
import { computeFramedQuadPoints } from './shaders';
import type { QuadCorners, StudioConfig } from '../config/studioConfig';

export type StudioView = 'DOOR' | 'ROOM' | 'COMPUTER' | 'GALLERY' | 'ABOUT_ME';

export interface CornerDragState {
  mode: 'corner' | 'move';
  view: 'GALLERY' | 'COMPUTER';
  targetIndex: number;
  cornerIndex?: number;
  startUV?: { x: number; y: number };
  startCorners?: QuadCorners;
}

export interface CornerEditorContext {
  config: StudioConfig;
  getCurrentView: () => StudioView;
  getGalleryDetailIndex: () => number | null;
  galleryGroup: THREE.Group;
  computerGroup: THREE.Group;
  liveGalleryCorners: QuadCorners[];
  liveComputerCorners: QuadCorners;
  galleryPlaneW: number;
  galleryPlaneH: number;
  galleryZ: number;
  computerPlaneW: number;
  computerPlaneH: number;
  computerZ: number;
  updateGalleryArtworkGeometry: (index: number) => void;
  updateComputerScreenGeometry: () => void;
  getDragState: () => CornerDragState | null;
  getHoveredHandleMesh: () => THREE.Mesh | null;
  markSceneDirty: () => void;
}

export interface CornerEditorController {
  galleryHandleMeshes: THREE.Mesh[];
  computerHandleMeshes: THREE.Mesh[];
  syncCornerEditorUI: () => void;
  refreshAllOverlays: () => void;
  renderDevBoxContent: () => void;
  setSelectedGallery: (idx: number) => void;
  logCurrentBlock: (label: string) => void;
}

export function createCornerEditor(ctx: CornerEditorContext): CornerEditorController {
  const COLOR_HANDLE_DEFAULT = 0xffffff;
  const COLOR_HANDLE_ACTIVE = 0x22d3ee;
  const COLOR_LINE_SELECTED = 0x22d3ee;
  const COLOR_LINE_IDLE = 0xfbbf24;

  const galleryHandleMeshes: THREE.Mesh[] = [];
  const computerHandleMeshes: THREE.Mesh[] = [];
  const galleryOutlineObjs: THREE.LineLoop[] = [];

  let selectedGalleryIndex = 0;
  let copyFeedbackTimer = 0;

  const devBox = document.createElement('div');
  devBox.id = 'dev-corner-editor-box';
  devBox.style.cssText = [
    'position: fixed',
    'top: 16px',
    'left: 16px',
    'z-index: 60',
    'width: 340px',
    'max-width: calc(100vw - 32px)',
    'background: rgba(15, 18, 25, 0.92)',
    'color: #f3f4f6',
    'border: 1px solid rgba(255, 255, 255, 0.22)',
    'border-radius: 10px',
    'padding: 10px 12px',
    'font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    'font-size: 12px',
    'line-height: 1.4',
    'box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45)',
    'backdrop-filter: blur(8px)',
    'user-select: text',
    'display: none'
  ].join('; ');

  const devHeader = document.createElement('div');
  devHeader.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;';
  const devTitle = document.createElement('strong');
  devTitle.style.cssText = 'font-size:12px; color:#22d3ee; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;';
  const devHint = document.createElement('span');
  devHint.textContent = 'Drag corners · Drag center';
  devHint.style.cssText = 'font-size:10px; color:#9ca3af; white-space:nowrap;';
  devHeader.appendChild(devTitle);
  devHeader.appendChild(devHint);

  const devTabs = document.createElement('div');
  devTabs.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; margin-bottom:8px;';

  const devCode = document.createElement('pre');
  devCode.style.cssText = [
    'margin: 0 0 8px 0',
    'padding: 8px',
    'background: rgba(0, 0, 0, 0.45)',
    'border: 1px solid rgba(255, 255, 255, 0.12)',
    'border-radius: 6px',
    'overflow-x: auto',
    'font-size: 11px',
    'line-height: 1.45',
    'color: #e5e7eb'
  ].join('; ');

  const devActions = document.createElement('div');
  devActions.style.cssText = 'display:flex; gap:6px; align-items:center;';
  const btnCss =
    'padding:5px 10px; border-radius:6px; border:1px solid rgba(255,255,255,0.2); background:#1f2937; color:#fff; cursor:pointer; font:inherit; font-size:11px; font-weight:600;';
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy Block';
  copyBtn.style.cssText = btnCss + ' background:#0891b2; border-color:#22d3ee;';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Reset to Config';
  resetBtn.style.cssText = btnCss;
  devActions.appendChild(copyBtn);
  devActions.appendChild(resetBtn);

  devBox.appendChild(devHeader);
  devBox.appendChild(devTabs);
  devBox.appendChild(devCode);
  devBox.appendChild(devActions);
  document.body.appendChild(devBox);

  const formatCornersBlock = (propName: string, corners: QuadCorners): string =>
    [
      `${propName}: [`,
      `  [${corners[0][0].toFixed(4)}, ${corners[0][1].toFixed(4)}], // Top-Left     [X, Y]`,
      `  [${corners[1][0].toFixed(4)}, ${corners[1][1].toFixed(4)}], // Top-Right    [X, Y]`,
      `  [${corners[2][0].toFixed(4)}, ${corners[2][1].toFixed(4)}], // Bottom-Left  [X, Y]`,
      `  [${corners[3][0].toFixed(4)}, ${corners[3][1].toFixed(4)}]  // Bottom-Right [X, Y]`,
      `]`
    ].join('\n');

  const createHandleMesh = (
    view: 'GALLERY' | 'COMPUTER',
    targetIndex: number,
    cornerIndex: number,
    handleSize: number
  ): THREE.Mesh => {
    const group = new THREE.Mesh(
      new THREE.PlaneGeometry(handleSize * 1.45, handleSize * 1.45),
      new THREE.MeshBasicMaterial({
        color: 0x111827,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        fog: false
      })
    );
    group.renderOrder = 50;
    const innerMat = new THREE.MeshBasicMaterial({
      color: COLOR_HANDLE_DEFAULT,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      fog: false
    });
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(handleSize * 0.9, handleSize * 0.9), innerMat);
    inner.renderOrder = 51;
    group.add(inner);
    group.userData = { view, targetIndex, cornerIndex, innerMat };
    return group;
  };

  const createOutlineLoop = (): THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial> => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    const mat = new THREE.LineBasicMaterial({
      color: COLOR_LINE_IDLE,
      depthTest: false,
      depthWrite: false,
      fog: false
    });
    const loop = new THREE.LineLoop(geo, mat);
    loop.renderOrder = 49;
    return loop;
  };

  const syncOutlineAndHandles = (
    corners: QuadCorners,
    planeW: number,
    planeH: number,
    planeZ: number,
    zOffset: number,
    handles: THREE.Mesh[],
    outline: THREE.LineLoop,
    isSelected: boolean
  ): void => {
    const pts = computeFramedQuadPoints(corners, planeW, planeH, planeZ, zOffset);
    const rayScale = 0.992;
    const dragState = ctx.getDragState();
    const hoveredHandleMesh = ctx.getHoveredHandleMesh();

    handles.forEach((h, cIdx) => {
      h.position.copy(pts[cIdx]).multiplyScalar(rayScale);
      const active =
        hoveredHandleMesh === h ||
        (dragState !== null &&
          dragState.mode === 'corner' &&
          dragState.view === h.userData.view &&
          dragState.targetIndex === h.userData.targetIndex &&
          dragState.cornerIndex === cIdx);
      (h.userData.innerMat as THREE.MeshBasicMaterial).color.setHex(
        active ? COLOR_HANDLE_ACTIVE : COLOR_HANDLE_DEFAULT
      );
      h.scale.setScalar(active ? 1.25 : 1.0);
    });

    const posArr = outline.geometry.attributes.position.array as Float32Array;
    [0, 1, 3, 2].forEach((cornerIdx, i) => {
      posArr[i * 3] = pts[cornerIdx].x * rayScale;
      posArr[i * 3 + 1] = pts[cornerIdx].y * rayScale;
      posArr[i * 3 + 2] = pts[cornerIdx].z * rayScale;
    });
    outline.geometry.attributes.position.needsUpdate = true;
    (outline.material as THREE.LineBasicMaterial).color.setHex(
      isSelected ? COLOR_LINE_SELECTED : COLOR_LINE_IDLE
    );
  };

  ctx.config.galleryArtworks.forEach((_, idx) => {
    const outline = createOutlineLoop();
    ctx.galleryGroup.add(outline);
    galleryOutlineObjs.push(outline);
    for (let c = 0; c < 4; c++) {
      const h = createHandleMesh('GALLERY', idx, c, 0.9);
      ctx.galleryGroup.add(h);
      galleryHandleMeshes.push(h);
    }
  });

  const computerOutlineObj = createOutlineLoop();
  ctx.computerGroup.add(computerOutlineObj);
  for (let c = 0; c < 4; c++) {
    const h = createHandleMesh('COMPUTER', 0, c, 0.95);
    ctx.computerGroup.add(h);
    computerHandleMeshes.push(h);
  }

  const refreshAllOverlays = (): void => {
    ctx.config.galleryArtworks.forEach((_, idx) => {
      const handles = galleryHandleMeshes.slice(idx * 4, idx * 4 + 4);
      syncOutlineAndHandles(
        ctx.liveGalleryCorners[idx],
        ctx.galleryPlaneW,
        ctx.galleryPlaneH,
        ctx.galleryZ,
        0.4,
        handles,
        galleryOutlineObjs[idx],
        idx === selectedGalleryIndex
      );
    });
    syncOutlineAndHandles(
      ctx.liveComputerCorners,
      ctx.computerPlaneW,
      ctx.computerPlaneH,
      ctx.computerZ,
      0.3,
      computerHandleMeshes,
      computerOutlineObj,
      true
    );
    ctx.markSceneDirty();
  };

  const getActiveSnippet = (): string => {
    if (ctx.getCurrentView() === 'COMPUTER') {
      return formatCornersBlock('computerScreenCorners', ctx.liveComputerCorners);
    }
    return formatCornersBlock(
      'frameCorners',
      ctx.liveGalleryCorners[selectedGalleryIndex] || ctx.liveGalleryCorners[0]
    );
  };

  const renderDevBoxContent = (): void => {
    const view = ctx.getCurrentView();
    const showBox = ctx.config.behavior.showCornerEditorBox;
    const visible =
      showBox && ((view === 'GALLERY' && ctx.getGalleryDetailIndex() === null) || view === 'COMPUTER');
    devBox.style.display = visible ? 'block' : 'none';
    if (!visible) return;

    devTabs.innerHTML = '';
    if (view === 'GALLERY') {
      const art = ctx.config.galleryArtworks[selectedGalleryIndex];
      devTitle.textContent = `Gallery: ${art?.title?.es || art?.id || `#${selectedGalleryIndex + 1}`}`;
      ctx.config.galleryArtworks.forEach((item, idx) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.textContent = `${idx + 1}. ${item.id}`;
        const active = idx === selectedGalleryIndex;
        tab.style.cssText = [
          'padding: 3px 7px',
          'border-radius: 5px',
          'border: 1px solid ' + (active ? '#22d3ee' : 'rgba(255,255,255,0.18)'),
          'background: ' + (active ? 'rgba(34,211,238,0.2)' : 'rgba(255,255,255,0.06)'),
          'color: ' + (active ? '#67e8f9' : '#d1d5db'),
          'cursor: pointer',
          'font: inherit',
          'font-size: 10px'
        ].join('; ');
        tab.addEventListener('click', () => {
          selectedGalleryIndex = idx;
          refreshAllOverlays();
          renderDevBoxContent();
        });
        devTabs.appendChild(tab);
      });
    } else {
      devTitle.textContent = 'Computer Video Screen';
    }

    devCode.textContent = getActiveSnippet();
  };

  const logCurrentBlock = (label: string): void => {
    const snippet = getActiveSnippet();
    console.log(`[Corner Editor - ${label}]\n${snippet}`);
  };

  copyBtn.addEventListener('click', () => {
    const snippet = getActiveSnippet();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(snippet).catch(() => {});
    }
    logCurrentBlock('Copied');
    copyBtn.textContent = 'Copied!';
    clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = window.setTimeout(() => {
      copyBtn.textContent = 'Copy Block';
    }, 1200);
  });

  resetBtn.addEventListener('click', () => {
    if (ctx.getCurrentView() === 'COMPUTER') {
      ctx.config.computerScreenCorners.forEach((pt, i) => {
        ctx.liveComputerCorners[i] = [pt[0], pt[1]];
      });
      ctx.updateComputerScreenGeometry();
      logCurrentBlock('Reset Computer');
    } else if (ctx.getCurrentView() === 'GALLERY') {
      const orig = ctx.config.galleryArtworks[selectedGalleryIndex].frameCorners;
      orig.forEach((pt, i) => {
        ctx.liveGalleryCorners[selectedGalleryIndex][i] = [pt[0], pt[1]];
      });
      ctx.updateGalleryArtworkGeometry(selectedGalleryIndex);
      logCurrentBlock(`Reset ${ctx.config.galleryArtworks[selectedGalleryIndex].id}`);
    }
    refreshAllOverlays();
    renderDevBoxContent();
  });

  const syncCornerEditorUI = (): void => {
    refreshAllOverlays();
    renderDevBoxContent();
  };

  syncCornerEditorUI();
  console.info(
    '[Corner Editor ACTIVE] Open Gallery or Computer view to drag corners (or drag image center to move).'
  );

  return {
    galleryHandleMeshes,
    computerHandleMeshes,
    syncCornerEditorUI,
    refreshAllOverlays,
    renderDevBoxContent,
    setSelectedGallery: (idx: number) => {
      selectedGalleryIndex = idx;
      refreshAllOverlays();
      renderDevBoxContent();
    },
    logCurrentBlock
  };
}
