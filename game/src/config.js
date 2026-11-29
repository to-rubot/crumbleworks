// CRUMBLEWORKS — tuning constants. Everything the game feels like lives here:
// gravity, solver quality, world bounds behaviour and the colour palette.
export const CONFIG = {
  gravity: 1500,          // px / s^2, scaled by the gravity slider (0..2)
  wind: 0,                // px / s^2, set by the wind slider (-400..400)
  substeps: 2,            // physics substeps per frame step
  iterations: 6,          // constraint solver iterations per substep
  maxBodies: 110,         // sandbox cap so a click-happy player stays smooth
  airDrag: 0.999,         // velocity kept per substep
  groundFriction: 0.86,   // tangential velocity kept on ground contact
  bodyFriction: 0.92,     // tangential velocity kept on body contact
  maxSpeed: 2600,         // px / s, anti-tunnelling cap
  palette: {
    skyTop: '#1b2a4a', skyBottom: '#0d1526',
    ground: '#26314d', groundLine: '#7ee0c2',
    grid: 'rgba(126,224,194,0.07)',
    crate: '#e0a458', crateEdge: '#8a5a24',
    ball: '#ef6461', ballEdge: '#8e2f2c',
    plank: '#c98d4e', plankEdge: '#7d5222',
    beam: '#9fb4c7', beamEdge: '#5a7186',
    wheel: '#3d4756', wheelEdge: '#141a23', hub: '#ffd166',
    tri: '#7bc96f', triEdge: '#3f7038',
    balloon: '#f27bb5', balloonEdge: '#93386a',
    bomb: '#2b2f36', bombEdge: '#0c0e11',
    rocket: '#e8eef4', rocketEdge: '#7a8ca0', rocketFin: '#ef6461',
    star: '#ffd93b', starEdge: '#a87f00',
    static: '#4a5a75', staticEdge: '#2b3648',
    rope: '#d8c690', spring: '#7ee0c2',
  },
};
