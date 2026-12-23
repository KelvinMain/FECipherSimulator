/// <reference types="vite/client" />

interface CipherDesktop {
  imageUrl: (fileName: string) => string;
  cardsDir: () => Promise<string>;
  listImages: () => Promise<string[]>;
}

interface Window {
  cipher?: CipherDesktop;
}
