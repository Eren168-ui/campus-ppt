#!/usr/bin/env node
// Optional motion-video preparation helper for campus-ppt (requires local ffmpeg + ffprobe).
// Usage:
//   node scripts/prep-motion-video.mjs pad <in.png> <out-16x9.png> [--size 940] [--width 940] [--bg 000000]
//   node scripts/prep-motion-video.mjs loop-asset <in.mp4> <out.mp4> [--crop 960x640] [--fade 1.2]
//   node scripts/prep-motion-video.mjs loop-elem <in.mp4> <out.mp4> [--crop 660] [--out-size 720] [--fade 1.2]
//   node scripts/prep-motion-video.mjs loop-scene <in.mp4> <out.mp4> [--fade 1.2]

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function usage() {
  console.error([
    'Usage:',
    '  node scripts/prep-motion-video.mjs pad <in.png> <out-16x9.png> [--size 940] [--width 940] [--bg RRGGBB]',
    '  node scripts/prep-motion-video.mjs loop-asset <in.mp4> <out.mp4> [--crop 960x640] [--fade 1.2]',
    '  node scripts/prep-motion-video.mjs loop-elem <in.mp4> <out.mp4> [--crop 660] [--out-size 720] [--fade 1.2]',
    '  node scripts/prep-motion-video.mjs loop-scene <in.mp4> <out.mp4> [--fade 1.2]'
  ].join('\n'));
  process.exit(1);
}

function parseFlags(args) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--') && i + 1 < args.length) {
      flags[args[i].slice(2)] = args[++i];
    } else {
      pos.push(args[i]);
    }
  }
  return { pos, flags };
}

function checkBinary(name) {
  try {
    execFileSync(name, ['-version'], { stdio: 'ignore' });
  } catch {
    console.error(`Missing required command: ${name}. Install ffmpeg first (e.g. brew install ffmpeg).`);
    process.exit(2);
  }
}

function probeVideo(filePath) {
  const raw = execFileSync('ffprobe', [
    '-v', 'quiet', '-print_format', 'json',
    '-show_streams', '-show_format', filePath
  ], { encoding: 'utf8' });
  const info = JSON.parse(raw);
  const vs = info.streams.find(s => s.codec_type === 'video');
  if (!vs) throw new Error(`No video stream found in ${filePath}`);
  return {
    width: Number(vs.width),
    height: Number(vs.height),
    duration: Number(vs.duration || info.format.duration)
  };
}

const [cmd, ...rest] = process.argv.slice(2);
const options = {
  pad: ['size','width','bg'],
  'loop-asset': ['crop','fade'],
  'loop-elem': ['crop','out-size','fade'],
  'loop-scene': ['fade']
};
if (!Object.hasOwn(options,cmd)) usage();
const { pos, flags } = parseFlags(rest);
if (pos.length !== 2 || Object.keys(flags).some(k=>!options[cmd].includes(k))) usage();
function dimension(value, max=8192) {
  const n=Number(value);
  if (!Number.isInteger(n) || n<2 || n>max) throw Error(`Invalid dimension: ${value} (max ${max})`);
  return n;
}

const inputPath = path.resolve(pos[0]);
const outputPath = path.resolve(pos[1]);
if (!fs.existsSync(inputPath)) {
  console.error(`Input not found: ${inputPath}`);
  process.exit(1);
}
if (fs.existsSync(outputPath)) throw Error('Output exists. Choose a new path: '+outputPath);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
checkBinary('ffmpeg');

if (cmd === 'pad') {
  const size = dimension(flags.size ?? 940,1080);
  const width = dimension(flags.width ?? size,1920);
  const bg = (flags.bg ?? '000000').replace(/^#/,'');
  if (!/^[0-9a-f]{6}$/i.test(bg)) throw Error('Use a six-digit RGB value for --bg');
  // Composite alpha, including transparent pixels inside the source, onto an opaque matte.
  execFileSync('ffmpeg', [
    '-n', '-v', 'error', '-i', inputPath,
    '-filter_complex', `color=c=0x${bg}:s=1920x1080,format=rgb24[bg];`+
      `[0:v]format=rgba,scale=${width}:${size}:force_original_aspect_ratio=decrease,setsar=1[fg];`+
      '[bg][fg]overlay=(W-w)/2:(H-h)/2:format=rgb,format=rgb24',
    '-frames:v','1',outputPath
  ], { stdio: 'inherit' });
  console.log(`Padded 16:9 frame saved: ${outputPath} (box ${width}x${size} on 1920x1080 #${bg})`);
  process.exit(0);
}

checkBinary('ffprobe');
const meta = probeVideo(inputPath);
if (!Number.isFinite(meta.duration) || !(Number(flags.fade ?? 1.2)>0)) throw Error('Invalid duration or fade');
const fade = Math.max(0.4, Math.min(meta.duration / 3, Number(flags.fade || 1.2)));
const endBody = Number((meta.duration - fade).toFixed(3));
const endTail = Number(meta.duration.toFixed(3));
if (endBody <= fade + 0.5) {
  console.error(`Video too short (${meta.duration.toFixed(2)}s) for fade=${fade}s.`);
  process.exit(1);
}

let pre;
let crf;
if (cmd === 'loop-asset') {
  // Preserve natural colors and aspect ratio for opaque mascots and light-paper art.
  const crop = flags.crop ?? `${meta.width}x${meta.height}`;
  if (!/^\d+x\d+$/.test(crop)) throw Error('Use --crop WIDTHxHEIGHT');
  const [w,h] = crop.split('x').map((v,i)=>dimension(v,i ? meta.height : meta.width));
  if (w%2 || h%2) throw Error('Use even crop dimensions for yuv420p');
  pre = `crop=${w}:${h},format=yuv420p`;
  crf = '22';
} else if (cmd === 'loop-elem') {
  const cropSize = dimension(flags.crop ?? Math.min(meta.width, Math.round(meta.height * 0.916)),Math.min(meta.width,meta.height));
  const outSize = dimension(flags['out-size'] ?? 720);
  if (outSize%2) throw Error('Use an even output size for yuv420p');
  const cx = Math.floor((meta.width - cropSize) / 2);
  const cy = Math.floor((meta.height - cropSize) / 2);
  pre = `crop=${cropSize}:${cropSize}:${cx}:${cy},scale=${outSize}:${outSize}:flags=lanczos,eq=brightness=-0.015:contrast=1.02,format=yuv420p`;
  crf = '22';
} else {
  if (Math.abs(meta.width/meta.height-16/9)>0.01) throw Error('loop-scene needs a 16:9 clip. Use loop-asset to retain other ratios.');
  pre = 'scale=1280:720:flags=lanczos,format=yuv420p';
  crf = '23';
}

const fc = [
  `[0:v]${pre},fps=24,split=3[vbody][vtail][vhead]`,
  `[vbody]trim=start=${fade}:end=${endBody},setpts=PTS-STARTPTS[body]`,
  `[vtail]trim=start=${endBody}:end=${endTail},setpts=PTS-STARTPTS[tail]`,
  `[vhead]trim=start=0:end=${fade},setpts=PTS-STARTPTS[head]`,
  `[tail][head]blend=all_expr='A*(1-min(1,T/${fade}))+B*min(1,T/${fade})'[seam]`,
  `[body][seam]concat=n=2:v=1:a=0,format=yuv420p[out]`
].join(';');

execFileSync('ffmpeg', [
  '-n', '-v', 'error', '-i', inputPath,
  '-filter_complex', fc, '-map', '[out]',
  '-an', '-c:v', 'libx264', '-crf', crf, '-preset', 'medium',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath
], { stdio: 'inherit' });

const mb = (fs.statSync(outputPath).size / 1024 / 1024).toFixed(2);
console.log(`Built crossfade loop (${cmd}): ${outputPath} (${mb} MB, ~${(meta.duration - fade).toFixed(1)}s)`);
