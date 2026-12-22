// Global motion: runs once on the client before the first page initializes.
import { startAltitude } from './altitude';
import { startMenu } from './menu';
import { startAnchors } from './anchors';

export function setupMotion() {
  startAltitude();
  startMenu();
  startAnchors();
}
