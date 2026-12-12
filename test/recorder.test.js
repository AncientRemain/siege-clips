'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { encoderArgs, videoFilter } = require('../src/recorder');
const { outputVideoArgs } = require('../src/clipper');

test('the buffer encoder is kept light', () => {
  const nv = encoderArgs('h264_nvenc', 'high', 60);
  assert.equal(nv[nv.indexOf('-preset') + 1], 'p2');
  assert.equal(nv[nv.indexOf('-g') + 1], '120');
  const x = encoderArgs('libx264', 'high', 60);
  assert.equal(x[x.indexOf('-preset') + 1], 'ultrafast');
  assert.equal(x[x.indexOf('-threads') + 1], '4');
});

test('captured frames go straight to GPU encoders, at the screen size', () => {
  assert.equal(videoFilter('h264_nvenc', { w: 1920, h: 1080 }), null);
  assert.equal(videoFilter('h264_amf', null), null);
  assert.equal(videoFilter('libx264', { w: 1920, h: 1080 }), 'hwdownload,format=bgra,scale=1920:1080,format=yuv420p');
  assert.equal(videoFilter('h264_qsv', null), 'hwdownload,format=bgra,format=nv12');
});

test('clips from GPU-decoded frames keep them on the GPU', () => {
  assert.ok(!outputVideoArgs('h264_nvenc', 'high', 60, true).includes('-pix_fmt'));
  assert.ok(outputVideoArgs('h264_nvenc', 'high', 60, false).includes('-pix_fmt'));
  assert.ok(outputVideoArgs('libx264', 'high', 60, false).includes('-pix_fmt'));
});
