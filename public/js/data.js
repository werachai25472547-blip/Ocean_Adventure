// Characters, colours, emotes — the content of the customisation screens.

// Anchor values are fractions of the (unflipped) fish image: [x, y, width, rotationDeg]
// hat  -> x/y is the bottom-centre of a hat-type emote
// eyes -> x/y is the centre of an eye-type emote
export const CHARACTERS = [
  { id: 'goldfish', name: 'Goldie',  src: 'assets/fish/goldfish.png', hat: [0.30, 0.34, 0.25, -14], eyes: [0.27, 0.53, 0.28, -6] },
  { id: 'leaf',     name: 'Leafy',   src: 'assets/fish/leaf.png',     hat: [0.24, 0.31, 0.26, -10], eyes: [0.19, 0.50, 0.36, 4] },
  { id: 'blossom',  name: 'Blossom', src: 'assets/fish/blossom.png',  hat: [0.24, 0.33, 0.25, -12], eyes: [0.17, 0.50, 0.30, 0] },
  { id: 'koi',      name: 'Koi',     src: 'assets/fish/koi.png',      hat: [0.22, 0.36, 0.25, -12], eyes: [0.17, 0.65, 0.30, 2] },
  { id: 'puffer',   name: 'Puffy',   src: 'assets/fish/puffer.png',   hat: [0.34, 0.19, 0.36, -4],  eyes: [0.33, 0.39, 0.56, 2] },
  { id: 'shadow',   name: 'Shadow',  src: 'assets/fish/shadow.png',   hat: [0.25, 0.45, 0.27, -20], eyes: [0.19, 0.64, 0.34, 6] },
];

// The 8 colours sampled from the PDF palette (page 3)
export const COLORS = [
  { id: 'red',    hex: '#F75356' },
  { id: 'orange', hex: '#FF8A37' },
  { id: 'yellow', hex: '#FEDD54' },
  { id: 'blue',   hex: '#1E8FFD' },
  { id: 'green',  hex: '#79C44D' },
  { id: 'pink',   hex: '#FF88B1' },
  { id: 'purple', hex: '#AA63FF' },
  { id: 'navy',   hex: '#435D7B' },
];

// Emotes from the PDF (page 4). type decides which anchor is used.
export const EMOTES = [
  { id: 'crown',   src: 'assets/emotes/crown.png',   type: 'hat',  scale: 1.0, ar: 193 / 253 },
  { id: 'sailor',  src: 'assets/emotes/sailor.png',  type: 'hat',  scale: 1.0, ar: 142 / 198 },
  { id: 'glasses', src: 'assets/emotes/glasses.png', type: 'eyes', scale: 1.0, ar: 107 / 226 },
  { id: 'bow',     src: 'assets/emotes/bow.png',     type: 'hat',  scale: 0.9, ar: 133 / 218 },
  { id: 'star',    src: 'assets/emotes/star.png',    type: 'hat',  scale: 0.7, ar: 183 / 176 },
  { id: 'flower',  src: 'assets/emotes/flower.png',  type: 'hat',  scale: 0.7, ar: 182 / 191 },
];

export const ITEMS = {
  net:   { id: 'net',   src: 'assets/items/net.png',   size: 190 },
  wheel: { id: 'wheel', src: 'assets/items/wheel.png', size: 175 },
};

export const SCREENS = ['title', 'select', 'color', 'emote', 'name', 'ready', 'game', 'clear', 'finish', 'release', 'bye'];
