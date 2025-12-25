
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const { exec, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');


const si = require('systeminformation');
const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());
console.log('--- HandBrake Server Backend Starting ---');

const uploadDir = path.join(__dirname, 'uploads');
const processedDir = path.join(__dirname, 'processed');

if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
if (!fs.existsSync(processedDir)) fs.mkdirSync(processedDir);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

// Persistent job store
const { loadJobs, saveJobs } = require('./jobStore');
let jobs = loadJobs();

// Upload video
app.post('/api/upload', upload.single('video'), (req, res) => {
  console.log('[UPLOAD] Incoming upload request');
  if (!req.file) {
    console.log('[UPLOAD] No file uploaded');
    return res.status(400).json({ error: 'No file uploaded' });
  }
  console.log(`[UPLOAD] Uploaded file: ${req.file.filename}`);
  res.json({ filename: req.file.filename });
});

// List uploaded videos
app.get('/api/videos', (req, res) => {
  console.log('[VIDEOS] Listing uploaded videos');
  fs.readdir(uploadDir, (err, files) => {
    if (err) {
      console.log('[VIDEOS] Failed to list videos');
      return res.status(500).json({ error: 'Failed to list videos' });
    }
    // Filter out .jpg thumbnails
    res.json(files.filter(f => !f.endsWith('.jpg')));
  });
});

// List processed videos
app.get('/api/processed', (req, res) => {
  console.log('[PROCESSED] Listing processed videos');
  fs.readdir(processedDir, (err, files) => {
    if (err) {
      console.log('[PROCESSED] Failed to list processed videos');
      return res.status(500).json({ error: 'Failed to list processed videos' });
    }
    // Filter out .jpg thumbnails
    res.json(files.filter(f => !f.endsWith('.jpg')));
  });
});

// Download processed video
app.get('/api/download/:filename', (req, res) => {
  const file = path.join(processedDir, req.params.filename);
  console.log(`[DOWNLOAD] Download request for: ${req.params.filename}`);
  if (!fs.existsSync(file)) {
    console.log('[DOWNLOAD] File not found');
    return res.status(404).json({ error: 'File not found' });
  }
  res.download(file);
});

// Delete a single job by jobId
app.delete('/api/job/:jobId', (req, res) => {
  const jobId = req.params.jobId;
  console.log(`[JOBS] Delete job: ${jobId}`);
  if (jobs[jobId]) {
    delete jobs[jobId];
    saveJobs(jobs);
    res.json({ deleted: true });
  } else {
    res.status(404).json({ error: 'Job not found' });
  }
});
// Clear all jobs history
app.delete('/api/jobs', (req, res) => {
  console.log('[JOBS] Clear all jobs history');
  jobs = {};
  saveJobs(jobs);
  res.json({ cleared: true });
});

// List HandBrake presets
app.get('/api/presets', (req, res) => {
  console.log('[PRESETS] Listing HandBrake presets');
  exec('HandBrakeCLI --preset-list', (err, stdout, stderr) => {
    if (err) {
      console.log('[PRESETS] Failed to get presets');
      return res.status(500).json({ error: 'Failed to get presets' });
    }
    // Parse preset names from output
    const presets = stdout.split('\n').filter(line => line.trim().startsWith('  ')).map(line => line.trim());
    res.json(presets);
  });
});


// Start HandBrake job with flexible options
app.post('/api/process', (req, res) => {
  console.log('[PROCESS] Start process request:', req.body);
  const { filename, outputExt, handbrakeOptions = [], customArgs = '', useGpu = false, encoder = '', processor = 'handbrake', ffmpegOptions = [] } = req.body;
  if (!filename) return res.status(400).json({ error: 'Missing filename' });
  if (!outputExt) return res.status(400).json({ error: 'Missing outputExt' });
  const inputPath = path.join(uploadDir, filename);
  if (!fs.existsSync(inputPath)) return res.status(400).json({ error: 'Input file does not exist' });
  const outputName = filename.replace(/\.[^/.]+$/, '') + '-' + Date.now() + '.' + outputExt;
  const outputPath = path.join(processedDir, outputName);
  const jobId = Date.now().toString();
  jobs[jobId] = { status: 'processing', progress: 0, output: outputName, filename, started: Date.now() };
  saveJobs(jobs);
  console.log(`[PROCESS] Job ${jobId} started: ${inputPath} -> ${outputPath}`);

  if (processor === 'ffmpeg') {
    // FFmpeg: NVDEC decode, custom encode, keep audio/subs
    let ffmpegArgs = [
      '-hwaccel', 'cuda', // Use NVDEC
      '-i', inputPath
    ];
    if (Array.isArray(ffmpegOptions)) {
      ffmpegArgs = ffmpegArgs.concat(ffmpegOptions);
    }
    // Always map all streams
    ffmpegArgs.push('-map', '0');
    // Overwrite output
    ffmpegArgs.push('-y', outputPath);
    console.log(`[PROCESS] FFmpeg command: ffmpeg ${ffmpegArgs.map(a => `'${a}'`).join(' ')}`);
    const proc = spawn('ffmpeg', ffmpegArgs);
    jobs[jobId].pid = proc.pid;
    saveJobs(jobs);
    console.log(`[PROCESS] Spawned FFmpeg with PID ${proc.pid}`);
    function parseFfmpegProgress(str) {
      // Example: frame=  100 fps=25 q=28.0 size=    1024kB time=00:00:04.00 bitrate=2096.0kbits/s speed=1.00x
      const timeMatch = str.match(/time=([0-9:.]+)/);
      if (timeMatch) {
        jobs[jobId].progress = timeMatch[1]; // show time
        // Estimate percent if duration is known
        if (!jobs[jobId].duration) {
          const durMatch = str.match(/Duration: ([0-9:.]+)/);
          if (durMatch) jobs[jobId].duration = durMatch[1];
        }
        if (jobs[jobId].duration) {
          // Convert HH:MM:SS.xx to seconds
          function toSeconds(t) {
            const parts = t.split(':');
            let s = 0;
            if (parts.length === 3) {
              s = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
            } else if (parts.length === 2) {
              s = parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
            } else {
              s = parseFloat(parts[0]);
            }
            return s;
          }
          const cur = toSeconds(timeMatch[1]);
          const total = toSeconds(jobs[jobId].duration);
          if (total > 0) {
            jobs[jobId].percent = Math.min(100, Math.round((cur / total) * 100));
          }
        }
      }
      saveJobs(jobs);
    }
    proc.stderr.on('data', data => {
      const str = data.toString();
      console.log(`[FFmpeg][${jobId}] STDERR:`, str);
      parseFfmpegProgress(str);
    });
    proc.on('error', err => {
      console.log(`[PROCESS] Failed to spawn FFmpeg:`, err);
    });
    proc.on('close', code => {
      jobs[jobId].status = code === 0 ? 'done' : 'error';
      saveJobs(jobs);
      console.log(`[PROCESS] Job ${jobId} finished with code ${code}`);
    });
    res.json({ jobId, output: outputName, ffmpegArgs });
    console.log(`[PROCESS] Response sent for job ${jobId}`);
  } else {
    // HandBrakeCLI (default)
    let args = ['-i', inputPath, '-o', outputPath];
    if (useGpu) {
      args.push('--enable-hw-decoding');
      if (!encoder) {
        args.push('-e', 'nvenc_h264');
      }
    }
    if (encoder) {
      args.push('-e', encoder);
    }
    if (Array.isArray(handbrakeOptions)) {
      args = args.concat(handbrakeOptions);
    }
    if (customArgs && typeof customArgs === 'string') {
      const custom = customArgs.match(/(?:[^"\s]+|"[^"]*")+/g) || [];
      args = args.concat(custom);
    }
    console.log(`[PROCESS] HandBrakeCLI command: HandBrakeCLI ${args.map(a => `'${a}'`).join(' ')}`);
    const proc = spawn('HandBrakeCLI', args);
    jobs[jobId].pid = proc.pid;
    saveJobs(jobs);
    console.log(`[PROCESS] Spawned HandBrakeCLI with PID ${proc.pid}`);
    function parseProgress(str) {
      const progressRe = /Encoding:.*?(\d+\.\d+) % \((\d+\.\d+) fps, avg (\d+\.\d+) fps, ETA ([0-9hms:]+)\)/;
      const match = str.match(progressRe);
      if (match) {
        const [, percent, fps, avgFps, eta] = match;
        jobs[jobId].progress = parseFloat(percent);
        jobs[jobId].fps = parseFloat(fps);
        jobs[jobId].avgFps = parseFloat(avgFps);
        jobs[jobId].eta = eta;
        console.log(`[HandBrakeCLI][${jobId}] Progress: ${percent}%, FPS: ${fps}, Avg FPS: ${avgFps}, ETA: ${eta}`);
      } else {
        const percentMatch = str.match(/Encoding:.*?(\d+\.\d+) %/);
        if (percentMatch) {
          jobs[jobId].progress = parseFloat(percentMatch[1]);
        }
      }
      saveJobs(jobs);
    }
    proc.stderr.on('data', data => {
      const str = data.toString();
      console.log(`[HandBrakeCLI][${jobId}] STDERR:`, str);
      parseProgress(str);
    });
    proc.stdout.on('data', data => {
      const str = data.toString();
      console.log(`[HandBrakeCLI][${jobId}] STDOUT:`, str);
      parseProgress(str);
    });
    proc.on('error', err => {
      console.log(`[PROCESS] Failed to spawn HandBrakeCLI:`, err);
    });
    proc.on('close', code => {
      jobs[jobId].status = code === 0 ? 'done' : 'error';
      saveJobs(jobs);
      console.log(`[PROCESS] Job ${jobId} finished with code ${code}`);
    });
    res.json({ jobId, output: outputName, args });
    console.log(`[PROCESS] Response sent for job ${jobId}`);
  }
// Stop a running job
app.post('/api/stop/:jobId', (req, res) => {
  const job = jobs[req.params.jobId];
  console.log(`[STOP] Stop request for job ${req.params.jobId}`);
  if (!job || !job.pid) {
    console.log('[STOP] Job not found or not running');
    return res.status(404).json({ error: 'Job not found or not running' });
  }
  try {
    process.kill(job.pid, 'SIGTERM');
    job.status = 'stopped';
    saveJobs(jobs);
    res.json({ stopped: true });
    console.log(`[STOP] Job ${req.params.jobId} stopped`);
  } catch (e) {
    console.log(`[STOP] Failed to stop job ${req.params.jobId}`);
    res.status(500).json({ error: 'Failed to stop process' });
  }
});
// System resource usage endpoint
app.get('/api/sysinfo', async (req, res) => {
  console.log('[SYSINFO] System info request');
  try {
    const [cpu, mem, disk, gpu] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.fsSize(),
      si.graphics()
    ]);
    res.json({
      cpu: cpu.currentLoad,
      memory: { used: mem.active, total: mem.total },
      disk: disk.map(d => ({ fs: d.fs, used: d.used, size: d.size })),
      gpu: gpu.controllers.map(g => ({ name: g.name, utilization: g.utilizationGpu, memoryUsed: g.memoryUsed, memoryTotal: g.memoryTotal }))
    });
    console.log('[SYSINFO] System info sent');
  } catch (e) {
    console.log('[SYSINFO] Failed to get system info');
    res.status(500).json({ error: 'Failed to get system info' });
  }
});
});

// Generate video thumbnail for uploaded or processed videos using ffmpeg (if available)
function serveThumbnail(folder) {
  return (req, res) => {
    const file = path.join(folder, req.params.filename);
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'File not found' });
    const thumbPath = file + '.jpg';
    exec(`ffmpeg -y -ss 00:00:10 -i "${file}" -frames:v 1 -q:v 2 "${thumbPath}"`, (err) => {
      if (err || !fs.existsSync(thumbPath)) {
        // Return a 1x1 transparent gif as placeholder
        res.set('Content-Type', 'image/gif');
        return res.send(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'));
      }
      res.sendFile(thumbPath);
    });
  };
}
app.get('/api/thumbnail/:filename', (req, res, next) => {
  console.log(`[THUMBNAIL] Request for upload thumbnail: ${req.params.filename}`);
  serveThumbnail(uploadDir)(req, res, next);
});
app.get('/api/processed-thumbnail/:filename', (req, res, next) => {
  console.log(`[THUMBNAIL] Request for processed thumbnail: ${req.params.filename}`);
  serveThumbnail(processedDir)(req, res, next);
});

// Get job status
app.get('/api/job/:jobId', (req, res) => {
  console.log(`[JOB] Status request for job ${req.params.jobId}`);
  const job = jobs[req.params.jobId];
  if (!job) {
    console.log('[JOB] Job not found');
    return res.status(404).json({ error: 'Job not found' });
  }
  res.json(job);
});

// List all jobs
app.get('/api/jobs', (req, res) => {
  console.log('[JOBS] List all jobs');
  res.json(jobs);
});

// Delete uploaded video and its thumbnail
app.delete('/api/upload/:filename', (req, res) => {
  console.log(`[DELETE] Delete upload: ${req.params.filename}`);
  const file = path.join(uploadDir, req.params.filename);
  const thumb = file + '.jpg';
  let ok = false;
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
    ok = true;
  }
  if (fs.existsSync(thumb)) {
    fs.unlinkSync(thumb);
    ok = true;
  }
  res.json({ deleted: ok });
});

// Delete processed video
app.delete('/api/processed/:filename', (req, res) => {
  console.log(`[DELETE] Delete processed: ${req.params.filename}`);
  const file = path.join(processedDir, req.params.filename);
  let ok = false;
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
    ok = true;
  }
  res.json({ deleted: ok });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
