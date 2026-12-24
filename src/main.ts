import './styles.css';
import { setupPwa } from './pwa';
import { App } from './ui/app';

const app = new App();
app.start();
setupPwa();
