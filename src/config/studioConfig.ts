export type LanguageCode = 'es' | 'en';
export type LocalizedText = Record<LanguageCode, string>;

export const DEFAULT_LANGUAGE: LanguageCode = 'es';
export const LANGUAGE_STORAGE_KEY = 'gabs_studio_lang';

export function pickText(text: LocalizedText, lang: LanguageCode): string {
  return text[lang] ?? text[DEFAULT_LANGUAGE];
}

export type CornerTuple = [number, number];
export type QuadCorners = [CornerTuple, CornerTuple, CornerTuple, CornerTuple];

export interface SceneImageEntry {
  src: string;
  fallback?: string;
  brightness?: number;
  shadowLift?: number;
  toneMapped?: boolean;
}

export interface ComputerVideoConfig {
  id: string;
  title: LocalizedText;
  src: string;
  infoText: LocalizedText;
  defaultSliderLevel: number;
  maxActualVolume: number;
  sliderStep: number;
  buttonStep: number;
}

export interface GalleryArtworkConfig {
  id: string;
  title: LocalizedText;
  imageSrc: string;
  fallbackSrc: string;
  infoText: LocalizedText;
  transparent: boolean;
  aspectRatio: number;
  frameCorners: QuadCorners;
}

export interface CollageSlide {
  type: 'collage-3';
  left: string;
  topRight: string;
  bottomRight: string;
}

export type StorySlide = string | CollageSlide;

export interface NarrativeStoryConfig {
  id: string;
  title: LocalizedText;
  subheading: LocalizedText;
  synopsis: LocalizedText;
  images: StorySlide[];
}

export interface StudioLabels {
  pageTitle: LocalizedText;
  doorPopup: LocalizedText;
  deskPopup: LocalizedText;
  chillPopup: LocalizedText;
  galleryPopup: LocalizedText;
  aboutMeButton: LocalizedText;
  exitButton: LocalizedText;
  returnToRoomButton: LocalizedText;
  viewStoriesButton: LocalizedText;
  muteTrailer: LocalizedText;
  unmuteTrailer: LocalizedText;
  closeButton: LocalizedText;
  beachOn: LocalizedText;
  beachOff: LocalizedText;
  beachTitleOn: LocalizedText;
  beachTitleOff: LocalizedText;
  languageSwitcherAria: LocalizedText;
  fullscreenAria: LocalizedText;
  studioZonesAria: LocalizedText;
  galleryNavAria: LocalizedText;
  lowerVolume: LocalizedText;
  raiseVolume: LocalizedText;
  volumeSlider: LocalizedText;
  previousVideo: LocalizedText;
  nextVideo: LocalizedText;
  previousImage: LocalizedText;
  nextImage: LocalizedText;
  previousStory: LocalizedText;
  nextStory: LocalizedText;
  retryButton: LocalizedText;
  reloadStudioButton: LocalizedText;
  loadingArtwork: LocalizedText;
  artworkLoadFailed: LocalizedText;
  retryingArtwork: LocalizedText;
  loadingVideo: LocalizedText;
  bufferingVideo: LocalizedText;
  videoLoadFailed: LocalizedText;
  retryingVideo: LocalizedText;
  tapPlayVideo: LocalizedText;
  loadingGalleryImage: LocalizedText;
  galleryImageFailed: LocalizedText;
  loadingPage: LocalizedText;
  pageLoadFailed: LocalizedText;
  noStoryPages: LocalizedText;
  webglUnavailable: LocalizedText;
  webglContextLost: LocalizedText;
  storyPageWord: LocalizedText;
  storyPanelWord: LocalizedText;
  hideNote: LocalizedText;
  showNote: LocalizedText;
}

export interface StudioConfig {
  labels: StudioLabels;
  aboutMe: {
    heading: LocalizedText;
    bio: LocalizedText;
    avatarImage: string;
    email: LocalizedText;
  };
  behavior: {
    cameraFov: number;
    cameraTiltSideToSide: number;
    cameraTiltUpDown: number;
    cameraSmoothness: number;
    enableSketchyOutlines: boolean;
    enablePaperTexture: boolean;
    outlineChangeEveryFrames: number;
    outlineThinPx: number;
    outlineThickPx: number;
    outlineWobbleAmount: number;
    paperGrainStrength: number;
    loopFrameDurationsMs: [number, number, number, number];
    startMuted: boolean;
    enableCornerEditor: boolean;
    showCornerEditorBox: boolean;
  };
  uiAnimations: {
    buttonTrigger: 'idle' | 'hover' | 'both' | 'none';
    idleStyle: 'float' | 'bounce';
    enablePopupPopIn: boolean;
    enableModalPopIn: boolean;
  };
  sceneImages: {
    doorBase: SceneImageEntry;
    roomBase: SceneImageEntry;
    deskLayer: SceneImageEntry;
    chillLayer: SceneImageEntry;
    galleryLayer: SceneImageEntry;
    loopFrames: string[];
    loopFallbackGif: string;
    computerBase: SceneImageEntry;
    galleryBase: SceneImageEntry;
    narrativesBase: SceneImageEntry;
  };
  computerScreenCorners: QuadCorners;
  computerVideos: ComputerVideoConfig[];
  galleryArtworks: GalleryArtworkConfig[];
  narrativeStories: NarrativeStoryConfig[];
}

/* =========================================================================
   EASY CONTENT & BEHAVIOR EDITOR (NO CODING NEEDED!)
   Edit Spanish ('es') and English ('en') text, image/video links, and
   behavior numbers right here.
   RULE OF THUMB: Only edit text/URLs inside quotation marks ('...')
   or numbers after colons (:). Keep commas and brackets intact!
   ========================================================================= */
export const STUDIO_CONFIG: StudioConfig = {
  // --- 1. UI TEXT LABELS (SPANISH & ENGLISH) ---
  labels: {
    pageTitle: {
      es: 'Mini-Estudio Digital de Gab | Portafolio de Animación 2D',
      en: "Gab's Digital Mini-Studio | 2D Animation Portfolio"
    },
    doorPopup: {
      es: 'Haz clic para explorar el Mini-Estudio',
      en: 'Click to explore Mini-Studio'
    },
    deskPopup: {
      es: 'Animación y Animatic',
      en: 'Animation and Animatic'
    },
    chillPopup: {
      es: 'Narrativas y Personajes',
      en: 'Narratives & Characters'
    },
    galleryPopup: {
      es: 'Galería',
      en: 'Gallery'
    },
    aboutMeButton: {
      es: 'Sobre Mí',
      en: 'About Me'
    },
    exitButton: {
      es: 'Salir',
      en: 'Exit'
    },
    returnToRoomButton: {
      es: 'Volver al Estudio',
      en: 'Return to Room View'
    },
    viewStoriesButton: {
      es: 'Ver Historias',
      en: 'View Stories'
    },
    muteTrailer: {
      es: 'Silenciar Trailer',
      en: 'Mute Trailer'
    },
    unmuteTrailer: {
      es: 'Activar Sonido',
      en: 'Unmute Trailer'
    },
    closeButton: {
      es: 'Cerrar',
      en: 'Close'
    },
    beachOn: {
      es: 'Atmósfera Sonora: sí',
      en: 'Sound Atmosphere: on'
    },
    beachOff: {
      es: 'Atmósfera Sonora: no',
      en: 'Sound Atmosphere: off'
    },
    beachTitleOn: {
      es: 'Silenciar sonido ambiental de playa',
      en: 'Mute ambient beach sound'
    },
    beachTitleOff: {
      es: 'Activar sonido ambiental de playa',
      en: 'Turn on ambient beach sound'
    },
    languageSwitcherAria: {
      es: 'Cambiar idioma',
      en: 'Switch language'
    },
    fullscreenAria: {
      es: 'Pantalla completa (F)',
      en: 'Toggle Fullscreen (F)'
    },
    studioZonesAria: {
      es: 'zonas del estudio',
      en: 'studio zones'
    },
    galleryNavAria: {
      es: 'obras de la galería',
      en: 'gallery artworks'
    },
    lowerVolume: {
      es: 'bajar volumen',
      en: 'lower volume'
    },
    raiseVolume: {
      es: 'subir volumen',
      en: 'raise volume'
    },
    volumeSlider: {
      es: 'volumen',
      en: 'volume'
    },
    previousVideo: {
      es: 'video anterior',
      en: 'previous video'
    },
    nextVideo: {
      es: 'siguiente video',
      en: 'next video'
    },
    previousImage: {
      es: 'imagen anterior',
      en: 'previous image'
    },
    nextImage: {
      es: 'siguiente imagen',
      en: 'next image'
    },
    previousStory: {
      es: 'historia anterior',
      en: 'previous story'
    },
    nextStory: {
      es: 'siguiente historia',
      en: 'next story'
    },
    retryButton: {
      es: 'reintentar',
      en: 'retry'
    },
    reloadStudioButton: {
      es: 'recargar estudio',
      en: 'reload studio'
    },
    loadingArtwork: {
      es: 'cargando arte del estudio...',
      en: 'loading studio artwork...'
    },
    artworkLoadFailed: {
      es: 'no se pudo cargar parte del arte del estudio.',
      en: 'some studio artwork failed to load.'
    },
    retryingArtwork: {
      es: 'reintentando arte...',
      en: 'retrying artwork...'
    },
    loadingVideo: {
      es: 'cargando video...',
      en: 'loading video...'
    },
    bufferingVideo: {
      es: 'cargando búfer del video...',
      en: 'buffering video...'
    },
    videoLoadFailed: {
      es: 'no se pudo cargar el video.',
      en: 'could not load video.'
    },
    retryingVideo: {
      es: 'reintentando video...',
      en: 'retrying video...'
    },
    tapPlayVideo: {
      es: 'toca reproducir para iniciar el tráiler.',
      en: 'tap play to start trailer.'
    },
    loadingGalleryImage: {
      es: 'cargando obra...',
      en: 'loading artwork...'
    },
    galleryImageFailed: {
      es: 'no se pudo cargar la obra.',
      en: 'artwork could not be loaded.'
    },
    loadingPage: {
      es: 'cargando página...',
      en: 'loading page...'
    },
    pageLoadFailed: {
      es: 'no se pudo cargar la página.',
      en: 'page could not be loaded.'
    },
    noStoryPages: {
      es: 'aún no hay páginas disponibles para esta historia.',
      en: 'no pages available for this story yet.'
    },
    webglUnavailable: {
      es: 'La vista 3D del estudio no pudo iniciar en este navegador o contexto gráfico.',
      en: '3D studio view could not start on this browser or graphics context.'
    },
    webglContextLost: {
      es: 'El estudio 3D se pausó porque se perdió el contexto gráfico.',
      en: '3D studio paused because graphics context was lost.'
    },
    storyPageWord: {
      es: 'página',
      en: 'page'
    },
    storyPanelWord: {
      es: 'panel',
      en: 'panel'
    },
    hideNote: {
      es: 'ocultar',
      en: 'hide'
    },
    showNote: {
      es: 'ver nota',
      en: 'show note'
    }
  },

  // --- 2. ABOUT ME POPUP INFO ---
  aboutMe: {
    heading: {
      es: 'Sobre Mí',
      en: 'About Me'
    },
    bio: {
      es: 'Soy Gabriela Cintrón, y resuelvo la falta de representación puertorriqueña en el mundo de la animación 2D, creando nuevas narrativas centradas en temas universales que involucran aspectos puertorriqueños como ambiente natural, pero presente, mediante los pilares de Story, System y Showcase. Creé una experiencia web interactiva donde puedes explorar un estudio digital para conocer qué aporto con mis obras y quién soy como artista.',
      en: "I'm Gabriela Cintrón, and I address the lack of Puerto Rican representation in 2D animation by creating new narratives centered on universal themes that weave Puerto Rican cultural and natural elements organically into the world through Story, System, and Showcase. I built this interactive web experience so visitors can explore a digital mini-studio to discover what I bring through my work and who I am as an artist."
    },
    avatarImage: 'https://static.wixstatic.com/media/84c44d_7545a791e6c7484d96b1db978519a100~mv2.png',
    email: {
      es: 'Correo: gabrielacintron.contact@gmail.com',
      en: 'Email: gabrielacintron.contact@gmail.com'
    }
  },

  // --- 3. FUNCTIONALITY & ANIMATION NUMBERS (SAFE TO EXPERIMENT WITH!) ---
  behavior: {
    // Camera mouse-tilt limits (radians) and smoothness (0.01 = slow, 0.2 = snappy)
    cameraFov: 52,
    cameraTiltSideToSide: 0.23,
    cameraTiltUpDown: 0.16,
    cameraSmoothness: 0.08,

    // Main Base Sketchy Ink Outline + Paper Texture Shader
    enableSketchyOutlines: true,
    enablePaperTexture: true,
    outlineChangeEveryFrames: 15,  // Changes thickness & wobble every 15 frames
    outlineThinPx: 0.95,           // Thinnest outline (texture pixels)
    outlineThickPx: 2.05,          // Thickest outline (texture pixels)
    outlineWobbleAmount: 0.72,     // Edge jitter amount (0 = straight, 1.5 = wild)
    paperGrainStrength: 0.14,      // Paper texture intensity (0 = none, 0.25 = strong)

    // Looping character GIF timings in milliseconds [frame1, frame2, frame3, frame4]
    loopFrameDurationsMs: [1200, 500, 1120, 2000],

    // Start trailer muted (recommended by browsers)
    startMuted: true,

    // Corner Transform Editor (set true to drag artwork/video corners live & read values in F12 Console + box)
    enableCornerEditor: false,
    // Set false to hide the on-screen coordinate box (mouse passes straight through; values still print in F12 Console)
    showCornerEditorBox: false
  },

  // --- 3B. UI BUTTON & POPUP ANIMATION TRIGGERS ---
  // Choose buttonTrigger: 'idle' | 'hover' | 'both' | 'none'
  // Choose idleStyle:     'float' | 'bounce'
  uiAnimations: {
    buttonTrigger: 'none',
    idleStyle: 'float',
    enablePopupPopIn: false,
    enableModalPopIn: false
  },

  // --- 4. 2D PLANE BACKGROUND & LAYER IMAGES ---
  // Per-layer lighting controls (neutral defaults: brightness: 1.0, shadowLift: 0.0, toneMapped: true)
  // - brightness: 1.0 = original | > 1.0 brighter (e.g. 1.35) | < 1.0 darker
  // - shadowLift: 0.0 = original | > 0.0 lifts dark shadows (e.g. 0.35) | < 0.0 deepens shadows
  // - toneMapped: true = uses global exposure | false = keeps exact raw sRGB colors
  sceneImages: {
    doorBase: {
      src: '/assets/Door_Final_RENDER.png',
      fallback: 'https://static.wixstatic.com/media/84c44d_d5992faa860b4aa9aa8eb752fbf1bbdc~mv2.png',
      brightness: 1.3,
      shadowLift: 0.4,
      toneMapped: true
    },
    roomBase: {
      src: '/assets/render_reference.jpg',
      fallback: 'https://static.wixstatic.com/media/84c44d_3d66c7edb2c44123b844b6ca548a138a~mv2.jpg',
      brightness: 1,
      shadowLift: 0.0,
      toneMapped: true
    },
    deskLayer: {
      src: '/assets/anim_layer_render.png',
      fallback: 'https://static.wixstatic.com/media/84c44d_f5b1f8051f4b45688e80542fe505adec~mv2.png',
      brightness: 1,
      shadowLift: 0.3,
      toneMapped: true
    },
    chillLayer: {
      src: '/assets/narrative_layer_render.png',
      fallback: 'https://static.wixstatic.com/media/84c44d_7e92e99b27e049f0b7e062b3a28c07e5~mv2.png',
      brightness: 1,
      shadowLift: 0.3,
      toneMapped: true
    },
    galleryLayer: {
      src: '/assets/gallery_layer_render_w_paintings.png',
      fallback: 'https://static.wixstatic.com/media/84c44d_de10a729066e4619a0f182c0dea09891~mv2.png',
      brightness: 1,
      shadowLift: 0.1,
      toneMapped: true
    },
    loopFrames: [
      '/assets/loop_frame_1.png',
      '/assets/loop_frame_2.png',
      '/assets/loop_frame_3.png',
      '/assets/loop_frame_4.png'
    ],
    loopFallbackGif: 'https://static.wixstatic.com/media/84c44d_b7686b1dd4124a6f835a7f7dc04885f5~mv2.gif',
    computerBase: {
      src: '/assets/anim_zone_base_render.png',
      fallback: 'https://static.wixstatic.com/media/84c44d_4415070f37b34948b1ad85c277f210b2~mv2.jpg',
      brightness: 1.0,
      shadowLift: 0.0,
      toneMapped: true
    },
    galleryBase: {
      src: '/assets/gallery_zone_base_render.jpg',
      fallback: 'https://static.wixstatic.com/media/84c44d_6ba0fa539d574f5db5c438a87319d255~mv2.jpg',
      brightness: 1.0,
      shadowLift: 0.0,
      toneMapped: true
    },
    narrativesBase: {
      src: '/assets/narr_zone_base_render_fixed_flag.jpg',
      fallback: 'https://static.wixstatic.com/media/84c44d_6d2e5c4fd696420f9a5f4f5a5c9d1bab~mv2.jpg',
      brightness: 1.0,
      shadowLift: 0.0,
      toneMapped: true
    }
  },

  // --- 5. COMPUTER BASE VIDEOS & SCREEN CORNERS ---
  // computerScreenCorners guide: 0.0 (left/top) to 1.0 (right/bottom) on computerBase
  computerScreenCorners: [
    [0.2643, 0.2570], // Top-Left     [X, Y]
    [0.4608, 0.2725], // Top-Right    [X, Y]
    [0.3123, 0.6214], // Bottom-Left  [X, Y]
    [0.4971, 0.5215]  // Bottom-Right [X, Y]
  ],
  computerVideos: [
    {
      id: 'cataclysm',
      title: {
        es: 'Cataclysm - Tráiler del Cortometraje',
        en: 'Cataclysm - Short Film Trailer'
      },
      src: '/assets/aistudio/Cataclysm_Trailer_c1a9fcd8.mp4',
      infoText: {
        es: 'En este cortometraje animado en 2D, un gato gigante causa estragos por el espacio mientras busca algo con qué jugar.',
        en: 'In this 2D animated short film, a giant cat wreaks havoc across space as it searches for something to play with.'
      },
      defaultSliderLevel: 50,
      maxActualVolume: 0.2,
      sliderStep: 5,
      buttonStep: 10
    },
    {
      id: 'hector',
      title: {
        es: 'Héctor',
        en: 'Hector'
      },
      src: 'https://video.wixstatic.com/video/84c44d_b691c4012f0044ac9d3a826d9db7b2b8/1080p/mp4/file.mp4',
      infoText: {
        es: 'Un joven llamado Héctor abandona su fiesta de graduación para estar a solas. Este video es un segmento de una escena de historia en progreso.',
        en: 'A young man named Hector leaves his prom party to be alone. This video is a segment of an unfinished story scene.'
      },
      defaultSliderLevel: 50,
      maxActualVolume: 1.0,
      sliderStep: 5,
      buttonStep: 10
    }
  ],

  // --- 6. GALLERY BASE ARTWORKS (IMAGES & POPUP DESCRIPTIONS) ---
  // frameCorners guide: percentages from 0.0 (left/top) to 1.0 (right/bottom) on galleryBase
  galleryArtworks: [
    {
      id: 'androidenv',
      title: {
        es: 'Conceptos de Entorno',
        en: 'Environment Concepts'
      },
      imageSrc: 'https://static.wixstatic.com/media/84c44d_8cff195cef724b2db7cf8158166af3f4~mv2.jpg',
      fallbackSrc: 'https://static.wixstatic.com/media/84c44d_8cff195cef724b2db7cf8158166af3f4~mv2.jpg',
      infoText: {
        es: 'Exploraciones de arte conceptual de entornos para una historia de ciencia ficción postapocalíptica.',
        en: 'Environment concept art explorations for a post-apocalyptic science fiction story.'
      },
      transparent: true,
      aspectRatio: 4050 / 2181,
      frameCorners: [
        [0.4713, 0.5627], // Top-Left     [X, Y]
        [0.5559, 0.5641], // Top-Right    [X, Y]
        [0.4697, 0.7168], // Bottom-Left  [X, Y]
        [0.5601, 0.7229]  // Bottom-Right [X, Y]
      ]
    },
    {
      id: 'knife',
      title: {
        es: 'Arte Conceptual: Cuchillo',
        en: 'Concept Art: Knife'
      },
      imageSrc: '/assets/knife_concept_art.jpg',
      fallbackSrc: 'https://static.wixstatic.com/media/84c44d_c593fca36de6444682358311ea688157~mv2.jpg',
      infoText: {
        es: 'Turnaround y conceptos base para un cuchillo que fue modelado, mapeado en UV y texturizado. El diseño combina materiales orgánicos e inorgánicos.',
        en: 'Turnaround and base concepts for a knife prop that was modeled, UV wrapped, and textured. The knife includes organic materials and inorganic materials.'
      },
      transparent: false,
      aspectRatio: 2395 / 1669,
      frameCorners: [
        [0.3183, 0.5452], // Top-Left     [X, Y]
        [0.4167, 0.5463], // Top-Right    [X, Y]
        [0.3045, 0.7106], // Bottom-Left  [X, Y]
        [0.4111, 0.7138]  // Bottom-Right [X, Y]
      ]
    },
    {
      id: 'cataclysm-first-concept',
      title: {
        es: '"Cataclysm" : Primer Concepto',
        en: 'Cataclysm: First Concept'
      },
      imageSrc: '/assets/Cataclysm First Concept.png',
      fallbackSrc: 'https://static.wixstatic.com/media/84c44d_6b0fbe72207847eab0142e80669ba75c~mv2.png',
      infoText: {
        es: 'El primer dibujo creado para el cortometraje "Cataclysm".',
        en: 'The first drawing created for the Cataclysm short film.'
      },
      transparent: false,
      aspectRatio: 2732 / 2048,
      frameCorners: [
        [0.3543, 0.3592], // Top-Left     [X, Y]
        [0.4437, 0.3503], // Top-Right    [X, Y]
        [0.3463, 0.4723], // Bottom-Left  [X, Y]
        [0.4404, 0.4658], // Bottom-Right [X, Y]
      ]
    },
    {
      id: 'unnamed-character',
      title: {
        es: 'Personaje Sin Nombre',
        en: 'Unnamed Character'
      },
      imageSrc: 'https://static.wixstatic.com/media/84c44d_e6cd8445336740a2a978c849ba89b62e~mv2.png',
      fallbackSrc: 'https://static.wixstatic.com/media/84c44d_e6cd8445336740a2a978c849ba89b62e~mv2.png',
      infoText: {
        es: 'Un personaje humanoide con temática punk y de fuego, con una hoja de rotación de la primera versión (arriba a la derecha), la versión final (abajo a la derecha) y una ilustración para experimentar con la iluminación.',
        en: 'A humanoid character with a punk and fire theme, featuring a turnaround for the first pass (top right), a turnaround for the final version (bottom right), and an illustration to experiment with lighting.'
      },
      transparent: true,
      aspectRatio: 3300 / 2550,
      frameCorners: [
        [0.4884, 0.3387], // Top-Left     [X, Y]
        [0.5867, 0.3281], // Top-Right    [X, Y]
        [0.4848, 0.4719], // Bottom-Left  [X, Y]
        [0.5931, 0.4686]  // Bottom-Right [X, Y]
      ]
    },
    {
      id: 'unfading-memories-mall-ext',
      title: {
        es: 'Unfading Memories: Centro Comercial Embrujado',
        en: 'Unfading Memories: Haunted Mall'
      },
      imageSrc: '/assets/Mall Exterior.png',
      fallbackSrc: 'https://static.wixstatic.com/media/84c44d_868ee5b0cf514169be299c1b069b5419~mv2.png',
      infoText: {
        es: 'El exterior del centro comercial embrujado donde ocurre la narrativa "Unfading Memories". Durante la creacion de la historia, ayudé con visualizar las ideas del escritor.',
        en: 'The exterior of the haunted mall in which the "Unfading Memories" narrative occurs. During the creation of the story, I helped with visualizing the writers ideas.',
      },
      transparent: false,
      aspectRatio: 2395 / 1669,
      frameCorners: [
        [0.6657, 0.5086], // Top-Left     [X, Y]
        [0.7370, 0.4386], // Top-Right    [X, Y]
        [0.6830, 0.7501], // Bottom-Left  [X, Y]
        [0.7821, 0.8163],  // Bottom-Right [X, Y]
      ]
    },
    {
      id: 'unfading-memories-mall-interior',
      title: {
        es: 'Unfading Memories: Arcade',
        en: 'Unfading Memories: Arcade',
      },
      imageSrc: '/assets/Mall Interior Concept 1.png',
      fallbackSrc: 'https://static.wixstatic.com/media/84c44d_4d263a0b036349d7ba50f31a0c353765~mv2.png',
      infoText: {
        es: 'El interior del centro comercial embrujado donde ocurre la narrativa "Unfading Memories". Se ve el punto de vista de la protagonista en lo que explora el centro comercial.',
        en: 'The interior of the haunted mall in which the "Unfading Memories" narrative occurs. The point of view of the protagonist is seen as she explores the abandoned mall.',
      },
      transparent: false,
      aspectRatio: 2732 / 2048,
      frameCorners: [
        [0.6342, 0.2723], // Top-Left     [X, Y]
        [0.6746, 0.1406], // Top-Right    [X, Y]
        [0.6453, 0.4348], // Bottom-Left  [X, Y]
        [0.6970, 0.3518],  // Bottom-Right [X, Y]
        ]
    }
  ],

  // --- 7. NARRATIVES BASE STORIES & COMIC SLIDES ---
  narrativeStories: [
    {
      id: 'para-siempre',
      title: {
        es: 'Para Siempre',
        en: 'Para Siempre'
      },
      subheading: {
        es: '(cómic de 15 páginas en progreso)',
        en: '(15-page comic work in progress)'
      },
      synopsis: {
        es: 'El día de su duodecimo cumpleaños, Cintia Santiago no puede evitar pensar en los cambios que se ocurriran en su vida. Motivada por su miedo de perder las cosas que la hacen feliz, pide un deseo para dejar de envejecer. Inesperadamente, su deseo se cumple, pero tras enfrentar nuevos problemas con su familia y amistades, pronto aprenderá que al intentar a aggararse a su pasado arriesga su futuro.',
        en: "On the day of her twelfth birthday, Cintia Santiago can't help but think about the upcoming changes that'll be occurring in her life. Fearing losing the things that make her happy, she makes a wish that makes it so she'll no longer age. To her surprise, the wish is granted, but after encountering new problems with her family and friends, she'll soon learn that in trying to hold on to her past, she risks her future."
      },
      images: [
        'https://static.wixstatic.com/media/84c44d_839277c49f664185bbca04876cdc36d9~mv2.png',
        'https://static.wixstatic.com/media/84c44d_4fb6cef3bcdc49ba9192b850b788ee18~mv2.png',
        'https://static.wixstatic.com/media/84c44d_248260acf81b4795943fc9a4fa575409~mv2.png',
        'https://static.wixstatic.com/media/84c44d_7d3a3673f9c54af58bbc3cb12693bffc~mv2.png',
        'https://static.wixstatic.com/media/84c44d_02afe455ceb945e49479e277d54c9e6f~mv2.png',
        {
          type: 'collage-3',
          left: 'https://static.wixstatic.com/media/84c44d_893c681dfa764482a61fb50d0798dea6~mv2.png',
          topRight: 'https://static.wixstatic.com/media/84c44d_a466388c73d440b1a86e20d94296d648~mv2.jpeg',
          bottomRight: 'https://static.wixstatic.com/media/84c44d_7e4597c409564d3685d17dda8e21b45d~mv2.png'
        }
      ]
    },
    {
      id: 'cataclysm',
      title: {
        es: 'Cataclysm',
        en: 'Cataclysm'
      },
      subheading: {
        es: '(cortometraje)',
        en: '(short film)'
      },
      synopsis: {
        es: 'Un cortometraje autodirigido y realizado en un lapso de tres meses. En él, un gato gigante siembra caos por el espacio mientras busca algo con qué jugar.',
        en: 'A self-directed short film made within the span of three months featuring a giant cat that wreaks havoc across space as it searches for something to play with.'
      },
      images: [
        'https://static.wixstatic.com/media/84c44d_f91e9eed2b68460fac6409a2d91096f9~mv2.png'
      ]
    }
  ]
};
