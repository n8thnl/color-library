// Color Library: pick colors from your images and keep them as named palettes.
// Wires the UI modules to the page's markup (index.html) and opens the library.
import { setupViewer } from './app/viewer.js';
import { setupPointer } from './app/pointer.js';
import { setupSide } from './app/side.js';
import { setupGallery } from './app/gallery.js';
import { setupIo } from './app/io.js';
import { setupStorage, openLibrary } from './app/storage.js';
import { setupSettings } from './app/settings.js';
import { setupControls } from './app/controls.js';
import { setupImageDrop } from './app/images.js';

setupControls();
setupSettings();
setupViewer();
setupPointer();
setupSide();
setupGallery();
setupIo();
setupStorage();
setupImageDrop();

openLibrary();
