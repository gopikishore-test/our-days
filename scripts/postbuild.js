// After `expo export --platform web`: add the home-screen icon + manifest so "Add to Home Screen" looks like an app.
const fs = require('fs');
const path = require('path');

const dist = path.join(__dirname, '..', 'dist');
const assets = path.join(__dirname, '..', 'assets', 'web');
for (const f of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
  fs.copyFileSync(path.join(assets, f), path.join(dist, f));
}
fs.writeFileSync(
  path.join(dist, 'manifest.webmanifest'),
  JSON.stringify({
    name: 'Our Days',
    short_name: 'Our Days',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#FFF7F8',
    theme_color: '#E85D75',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  }),
);

const file = path.join(dist, 'index.html');
let html = fs.readFileSync(file, 'utf8');
const tags = [
  '<link rel="manifest" href="./manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="./apple-touch-icon.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Our Days">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<meta name="theme-color" content="#E85D75">',
].join('\n');
if (!html.includes('</head>')) throw new Error('dist/index.html has no </head>');
fs.writeFileSync(file, html.replace('</head>', `${tags}\n</head>`));
console.log('postbuild: icons + manifest added');
