'use strict';

if (new URLSearchParams(window.location.search).get('mode') === 'lan') {
  window.LAN_MODE = true;
  window.LAN_TURN_ACTIVE = false;
  window.LAN_ROUND_TARGET = null;
  const raw = sessionStorage.getItem('warfront-lan-room');
  if (!raw) throw new Error('LAN room session is missing. Return to the LAN room.');
  const session = JSON.parse(raw);
  if (!/^[A-F0-9]{8}$/.test(session.code) || !/^[a-f0-9]{64}$/.test(session.token)
    || !Array.isArray(session.players) || !session.players.some(player => player.nationId === session.nationId)) {
    throw new Error('LAN room session is invalid. Return to the LAN room.');
  }
  window.LAN_SESSION = session;
  window.LAN_HUMAN_NATIONS = new Set(session.players.map(player => player.nationId));
  window.LAN_PROPOSALS = [];
  window.LAN_PROFILES = {};
  const gameActions = new Set(['time-control','laws-action','control-action','troop-interface-action']);
  window.addEventListener('message', event => {
    if (event.data?.type === 'restore-game' || event.data?.type === 'time-control'
      || (!window.LAN_TURN_ACTIVE && gameActions.has(event.data?.type))) {
      event.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('keydown', event => {
    if (!window.LAN_TURN_ACTIVE
      && !(event.target instanceof Element && event.target.closest('[data-lan-retry]'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}
