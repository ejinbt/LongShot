import './style.css';

// When clicked inside Reddit post, expands into full game view (game.html)
const btn = document.getElementById('btn-open-game');
btn?.addEventListener('click', (e) => {
  // In real Devvit Web:
  // import { requestExpandedMode } from '@devvit/web/client';
  // requestExpandedMode(e, 'game');
  window.location.href = './game.html';
});
