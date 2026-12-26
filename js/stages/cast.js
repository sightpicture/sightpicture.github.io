// How to get a phone's screen onto a TV. A web page can't turn on screen mirroring itself, so
// these are steps for the phone's own. The stage page and the Instructions tab both show them.
const STEPS = {
  iphone: { name: 'iPhone', steps: [
    'Put the iPhone and the TV on the same Wi-Fi.',
    'Swipe down from the top right corner, tap <strong>Screen Mirroring</strong> and pick your TV. This works with an Apple TV, and with TVs that have AirPlay.',
    'TV not listed? Use a USB-C or Lightning to HDMI adapter. It works with any TV that has an HDMI port.',
    'Turn off the rotation lock in the same corner menu, so the stage can fill the TV.',
  ] },
  android: { name: 'Android', steps: [
    'Put the phone and the TV on the same Wi-Fi.',
    'For a Google TV or Chromecast, open the Google Home app, hold down your TV\'s tile, then tap <strong>Cast</strong> and <strong>Cast my screen</strong>. On a Samsung phone, swipe down and tap <strong>Smart View</strong> instead.',
    'TV not listed? Use a USB-C to HDMI adapter. Check that your phone sends video over USB-C, because some don\'t.',
  ] },
};
const PLACE = 'Stand the phone on its side, right by the middle of the TV, with its screen facing you. Its front camera follows you.';
const DELAY = 'Casting over Wi-Fi adds a delay, so the stage moves a moment after you do. An adapter cable has the least. Your TV\'s game mode helps too.';

const isApple = () => /iPhone|iPod/.test(navigator.userAgent);
const list = p => `<ol class="prose">${p.steps.map(s => `<li>${s}</li>`).join('')}<li>${PLACE}</li></ol>`;

// For the phone in your hand.
export const castSteps = () => `${list(isApple() ? STEPS.iphone : STEPS.android)}<p class="hint">${DELAY}</p>`;
// For every phone.
export const castHelp = () => `${Object.values(STEPS).map(p => `<h4>From an ${p.name}${p.name === 'Android' ? ' phone' : ''} to a TV</h4>${list(p)}`).join('')}<p class="hint">${DELAY}</p>`;
