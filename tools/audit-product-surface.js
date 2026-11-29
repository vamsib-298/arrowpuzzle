// Run in a disposable, freshly opened localhost game, not a player's profile.
(async () => {
  if (location.hostname !== '127.0.0.1' || book.mode !== 'classic' || index !== 0 ||
      state.serial !== 0 || Object.keys(book.sessions).length !== 1 ||
      Object.keys(book.ledger).length || localStorage.getItem(storageKey + '.previous')) {
    throw Error('This audit requires a fresh disposable loopback origin.');
  }
  const screens = {};
  const text = el => (el.getAttribute('aria-label') || el.textContent).trim();
  const controls = root => [...root.querySelectorAll('button')]
    .filter(b => b.getClientRects().length).map(text);
  const recordSheet = name => {
    if (!sheet.open) throw Error('Expected an open dialog: ' + name);
    screens[name] = {
      title: by('sheetTitle').textContent,
      buttons: controls(sheet),
      fields: [...sheet.querySelectorAll('label')].map(l => l.firstChild.textContent.trim())
    };
  };
  const press = name => {
    const b = [...sheet.querySelectorAll('button')].find(el => text(el) === name);
    if (!b) throw Error('Missing dialog action: ' + name);
    b.click();
  };
  const inspect = (id, name) => { by(id).click(); recordSheet(name); };
  const initialControls = controls(document);
  const modesSeen = {};

  inspect('guide', 'guide1');
  for (let i = 2; i <= 4; i++) { press('Next tip'); recordSheet('guide' + i); }
  press('Start playing');
  inspect('pause', 'pause'); press('Resume');
  inspect('library', 'library'); press('Back');
  inspect('achievementsBtn', 'mastery'); press('Back');
  inspect('settings', 'settings');
  press('Shop & Sandbox Purchases'); recordSheet('sandbox'); press('Back to Settings');
  press('Cloud & Leaderboard Status'); recordSheet('onlineStatus'); press('Back to Settings');
  press('Done');
  inspect('studioBtn', 'editor');
  for (const tab of ['Text Puzzle', 'Solver Graph', 'Gen Lab', 'Replay Debugger']) {
    press(tab); recordSheet(tab);
  }
  press('Close');

  inspect('mode', 'modeMenu');
  for (const action of screens.modeMenu.buttons.filter(s => s !== 'Back')) {
    press(action);
    if (sheet.open) {
      recordSheet('workshop');
      press('Play this puzzle');
    }
    modesSeen[book.mode] = { title: by('title').textContent, lives: by('lives').textContent, arrows: board.arrows.length };
    by('mode').click();
  }
  press('Classic · three lives');
  // Dispatch through the rendered arrow control. No Hint control is used in this probe.
  const tap = id => svg.querySelector(`g[data-id="${id}"]`).dispatchEvent(new MouseEvent('click'));
  tap(0);
  const unsolicited = {
    hintsUsed: book.mastery.hintsUsed,
    highlighted: [...svg.querySelectorAll('.breakthrough')].map(p => Number(p.parentNode.dataset.id)),
    hintRay: !!svg.querySelector('.ray-guide'),
    live: state.live.slice()
  };
  by('undo').click();
  unsolicited.afterUndo = [...svg.querySelectorAll('.breakthrough')].map(p => {
    const id = Number(p.parentNode.dataset.id);
    return { id, blocked: board.blockers[id].some(b => state.live[b]) };
  });
  for (let i = 0; i < 3; i++) tap(1);
  recordSheet('failure');
  const lostLives = state.lives;
  const geometry = boardSignature(board);
  press('Retry puzzle');
  const retry = { lostLives, lives: state.lives, sameBoard: boardSignature(board) === geometry, attempts: state.history.length };
  by('library').click();
  sheet.querySelector('input').value = LEVELS.length;
  press('Open puzzle');
  // The stored witness is audit input, not a hint shown to a player.
  for (const id of LEVELS[index].solution) tap(id);
  const deadline = performance.now() + 3000;
  while (busy && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
  recordSheet('lastClassicWin');
  const terminal = { level: index + 1, status: Engine.status(state), next: controls(sheet).includes('Next puzzle') };
  return { initialControls, modesSeen, screens, unsolicited, retry, terminal };
})()
