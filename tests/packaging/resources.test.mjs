import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const check = async () => (await import('../../scripts/verify-resources.mjs')).verifyResources;
const withTag = tag => html.replace('</head>', () => tag + '</head>');

test('an offline build may include namespaces, documentation, embedded data and internal references', async () => {
  const verify = await check();
  verify(html.replace('</body>', () => [
    '<svg xmlns="http://www.w3.org/2000/svg"><use href="#drawing"/></svg>',
    '<p>See https://example.org/docs</p><!-- <img src="example.jpg"> -->',
    '<img src="data:image/png;base64,iVBORw0KGgo=">',
    '<style>p{background-image:url(data:image/png;base64,iVBORw0KGgo=);content:"https://example.org"}</style>',
    '</body>',
  ].join('')));
});

for (const [title, tag] of Object.entries({
  relative: '<img src="./icons.svg">',
  protocolRelative: '<link rel="preload" href="//cdn.example.org/app.css">',
  remote: '<script src="https://example.org/app.js"></script>',
  iframe: '<iframe src="data:text/html,"></iframe>',
  localFile: '<object data="file:///C:/image.png"></object>',
  media: '<video poster="poster.png"></video>',
  srcset: '<source srcset="data:image/png;base64,AAAA 1x, other.png 2x">',
  refresh: '<meta http-equiv="refresh" content="5; url=https://example.org">',
  svg: '<svg><image xlink:href="icons.svg"></image></svg>',
  svgFill: '<svg><path fill="url(icons.svg#x)"/></svg>',
  sheet: '<style>@import "./more.css";</style>',
  font: '<style>@font-face { font-family: W; src: url(//cdn.example.org/x.woff) }</style>',
  cssUrl: '<style>div{background:url("https://example.org/i")}</style>',
  inline: '<b style="background: url(&quot;picture.jpg&quot;)">text</b>',
  imageSet: '<style>a{background-image:image-set("file.webp" 1x)}</style>',
  base: '<base href="https://example.org">',
})) {
  test('detects an external or unsupported reference in ' + title, async () => {
    const verify = await check();
    assert.throws(() => verify(withTag(tag)), /resource|unsupported/i);
  });
}

test('requires the root, entry script in order, embedded CSS, WAV and all eight sheets', async () => {
  const verify = await check();
  for (const bad of [
    html.replace('<div id="root"></div>', ''),
    html.replace('<div id="root"></div>', '').replace('</body>', '<div id="root"></div></body>'),
    html.replace(/<script[\s\S]*?<\/script>/, ''),
    html.replace(/<style[\s\S]*?<\/style>/, ''),
    html.replace('data:audio/wav;base64,', ''),
    html.replace('data:image/png;base64,', ''),
  ]) {
    assert.notEqual(bad === html, true);
    assert.throws(() => verify(bad), /root|script|style|audio|image/i);
  }
});
