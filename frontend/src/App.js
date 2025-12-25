import React, { useState, useEffect } from 'react';
import './App.css';
import { Container, Typography, Box, Grid, Card, CardContent, CardActions, Button, TextField, Select, MenuItem, InputLabel, FormControl, LinearProgress, Snackbar, Alert } from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import PlayCircleOutlineIcon from '@mui/icons-material/PlayCircleOutline';
import DownloadIcon from '@mui/icons-material/Download';

const API = 'http://192.168.0.241:5000/api';

function App() {
  const [videos, setVideos] = useState([]);
  const [processed, setProcessed] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [outputExt, setOutputExt] = useState('mp4');
  const [jobs, setJobs] = useState({});
  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState(false);
  // HandBrake options
  const [videoEncoder, setVideoEncoder] = useState('x264');
  const [useGpu, setUseGpu] = useState(false);
  const [encoder, setEncoder] = useState('');
  const [videoQuality, setVideoQuality] = useState('22');
  const [audioEncoder, setAudioEncoder] = useState('av_aac');
  const [audioBitrate, setAudioBitrate] = useState('128');
  const [subtitleTracks, setSubtitleTracks] = useState('');
  const [extraOptions, setExtraOptions] = useState('');
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [sysinfo, setSysinfo] = useState(null);
  const [processor, setProcessor] = useState('handbrake');
  const [ffmpegOptions, setFfmpegOptions] = useState('');
  const [ffmpegVideoEncoder, setFfmpegVideoEncoder] = useState('libx264');
  const [ffmpegAudioEncoder, setFfmpegAudioEncoder] = useState('aac');
  const [ffmpegVideoBitrate, setFfmpegVideoBitrate] = useState('2000');
  const [ffmpegAudioBitrate, setFfmpegAudioBitrate] = useState('128');
  const [ffmpegOutputExt, setFfmpegOutputExt] = useState('mp4');
  const [ffmpegCRF, setFfmpegCRF] = useState('23');
  // Poll system info every 2s
  useEffect(() => {
    const interval = setInterval(() => {
      fetch(`${API}/sysinfo`).then(res => res.json()).then(setSysinfo);
    }, 2000);
    return () => clearInterval(interval);
  }, []);
  // Stop a running job

  useEffect(() => {
    fetchVideos();
    fetchProcessed();
  }, []);

  const API = 'http://192.168.0.241:5000/api'; // API endpoint
  useEffect(() => {
    const interval = setInterval(() => {
      fetch(`${API}/jobs`).then(res => res.json()).then(setJobs);
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const fetchVideos = () => fetch(`${API}/videos`).then(res => res.json()).then(setVideos);
  const fetchProcessed = () => fetch(`${API}/processed`).then(res => res.json()).then(setProcessed);

  const handleUpload = e => {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('video', selectedFile);
    fetch(`${API}/upload`, { method: 'POST', body: formData })
      .then(res => res.json())
      .then((data) => {
        setUploading(false);
        setSelectedFile(null);
        fetchVideos();
        setSnackbar({ open: true, message: 'Upload successful!', severity: 'success' });
      })
      .catch(() => {
        setUploading(false);
        setSnackbar({ open: true, message: 'Upload failed!', severity: 'error' });
      });
  };

  const handleProcess = filename => {
    if (!outputExt) return;
    setProcessing(true);
    const handbrakeOptions = [
      '-q', videoQuality,
      '-E', audioEncoder,
      '-B', audioBitrate
    ];
    if (subtitleTracks) {
      handbrakeOptions.push('-s', subtitleTracks);
    }
    let body = {
      filename,
      outputExt: processor === 'ffmpeg' ? ffmpegOutputExt : outputExt,
      handbrakeOptions,
      customArgs: extraOptions,
      useGpu,
      encoder,
      processor
    };
    if (processor === 'ffmpeg') {
      // Build ffmpeg options array
      let ffmpegOpts = [
        '-c:v', ffmpegVideoEncoder,
        '-b:v', ffmpegVideoBitrate + 'k',
        '-crf', ffmpegCRF,
        '-c:a', ffmpegAudioEncoder,
        '-b:a', ffmpegAudioBitrate + 'k',
        '-max_muxing_queue_size', '2048'
      ];
      if (ffmpegOptions) {
        ffmpegOpts = ffmpegOpts.concat(ffmpegOptions.match(/(?:[^"\s]+|"[^"]*")+/g) || []);
      }
      body.ffmpegOptions = ffmpegOpts;
    }
    fetch(`${API}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(res => res.json())
      .then(data => {
        setProcessing(false);
        setSnackbar({ open: true, message: 'Processing started!', severity: 'info' });
        setTimeout(fetchProcessed, 5000);
      })
      .catch(() => {
        setProcessing(false);
        setSnackbar({ open: true, message: 'Processing failed!', severity: 'error' });
      });
  };
  // Stop a running job
  const handleStopJob = jobId => {
    fetch(`${API}/stop/${jobId}`, { method: 'POST' })
      .then(() => setSnackbar({ open: true, message: 'Job stopped', severity: 'info' }));
  };

  // Delete a job entry
  const handleDeleteJob = jobId => {
    fetch(`${API}/job/${jobId}`, { method: 'DELETE' })
      .then(() => setSnackbar({ open: true, message: 'Deleted job entry', severity: 'info' }));
  };

  // Delete uploaded video
  const handleDeleteUpload = filename => {
    fetch(`${API}/upload/${filename}`, { method: 'DELETE' })
      .then(() => { fetchVideos(); setSnackbar({ open: true, message: 'Deleted uploaded video', severity: 'info' }); });
  };
  // Delete processed video
  const handleDeleteProcessed = filename => {
    fetch(`${API}/processed/${filename}`, { method: 'DELETE' })
      .then(() => { fetchProcessed(); setSnackbar({ open: true, message: 'Deleted processed video', severity: 'info' }); });
  };

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Typography variant="h4" align="center" gutterBottom>HandBrake Web UI</Typography>
      <Box component="form" onSubmit={handleUpload} sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 4 }}>
        <Button
          variant="contained"
          component="label"
          startIcon={<CloudUploadIcon />}
          disabled={uploading}
        >
          {selectedFile ? selectedFile.name : 'Select Video'}
          <input type="file" accept="video/*" hidden onChange={e => setSelectedFile(e.target.files[0])} />
        </Button>
        <Button type="submit" variant="contained" color="primary" disabled={uploading || !selectedFile}>
          {uploading ? 'Uploading...' : 'Upload'}
        </Button>
      </Box>

      <Typography variant="h5" sx={{ mt: 2, mb: 2 }}>Uploaded Videos</Typography>
      <Grid container spacing={3}>
        {videos.map(v => (
          <Grid item xs={12} sm={6} md={4} key={v}>
            <Card>
              <CardContent>
                <Typography variant="subtitle1" noWrap>{v}</Typography>
                <Box sx={{ display: 'flex', justifyContent: 'center', my: 1 }}>
                  <img src={`${API}/thumbnail/${v}`} alt="thumbnail" style={{width: 180, height: 100, objectFit: 'cover', borderRadius: 4}} onError={e => e.target.style.display='none'} />
                </Box>
                {/* <TextField label="Video Quality" type="number" fullWidth sx={{ my: 1 }} inputProps={{ min: 0, max: 51 }} value={videoQuality} onChange={e => setVideoQuality(e.target.value)} />
                <FormControl fullWidth sx={{ my: 1 }}>
                  <InputLabel>Audio Encoder</InputLabel>
                  <Select value={audioEncoder} label="Audio Encoder" onChange={e => setAudioEncoder(e.target.value)}>
                    <MenuItem value="av_aac">av_aac</MenuItem>
                    <MenuItem value="ac3">ac3</MenuItem>
                    <MenuItem value="mp3">mp3</MenuItem>
                    <MenuItem value="opus">opus</MenuItem>
                    <MenuItem value="vorbis">vorbis</MenuItem>
                    <MenuItem value="flac16">flac16</MenuItem>
                    <MenuItem value="flac24">flac24</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="Audio Bitrate (kbps)" type="number" fullWidth sx={{ my: 1 }} inputProps={{ min: 32, max: 512 }} value={audioBitrate} onChange={e => setAudioBitrate(e.target.value)} />
                <TextField label="Subtitle Tracks (e.g. 1,2)" fullWidth sx={{ my: 1 }} value={subtitleTracks} onChange={e => setSubtitleTracks(e.target.value)} />
                <FormControl fullWidth sx={{ my: 1 }}>
                  <InputLabel>Output Format</InputLabel>
                  <Select value={outputExt} label="Output Format" onChange={e => setOutputExt(e.target.value)}>
                    <MenuItem value="mp4">mp4</MenuItem>
                    <MenuItem value="mkv">mkv</MenuItem>
                    <MenuItem value="webm">webm</MenuItem>
                  </Select>
                </FormControl> */}
                <FormControl fullWidth sx={{ my: 1 }}>
                  <InputLabel>Processor</InputLabel>
                  <Select value={processor} label="Processor" onChange={e => setProcessor(e.target.value)}>
                    <MenuItem value="handbrake">HandBrakeCLI</MenuItem>
                    <MenuItem value="ffmpeg">FFmpeg (NVDEC decode + x264 encode)</MenuItem>
                  </Select>
                </FormControl>
                {processor === 'handbrake' && (
                  <>
                    <FormControl fullWidth sx={{ my: 1 }}>
                      <InputLabel>Encoder</InputLabel>
                      <Select value={encoder} label="Encoder" onChange={e => setEncoder(e.target.value)}>
                        <MenuItem value="">(Default)</MenuItem>
                        <MenuItem value="x264">x264 (CPU)</MenuItem>
                        <MenuItem value="x265">x265 (CPU)</MenuItem>
                        <MenuItem value="mpeg4">mpeg4</MenuItem>
                        <MenuItem value="nvenc_h264">nvenc_h264 (NVIDIA GPU)</MenuItem>
                        <MenuItem value="nvenc_hevc">nvenc_hevc (NVIDIA GPU)</MenuItem>
                        <MenuItem value="qsv_h264">qsv_h264 (Intel GPU)</MenuItem>
                        <MenuItem value="qsv_hevc">qsv_hevc (Intel GPU)</MenuItem>
                        <MenuItem value="vaapi_h264">vaapi_h264 (Linux GPU)</MenuItem>
                        <MenuItem value="vaapi_hevc">vaapi_hevc (Linux GPU)</MenuItem>
                      </Select>
                    </FormControl>
                    <Box sx={{ my: 1 }}>
                      <label>
                        <input type="checkbox" checked={useGpu} onChange={e => setUseGpu(e.target.checked)} />
                        {' '}Use GPU (if available)
                      </label>
                    </Box>
                    <TextField label="Video Quality" type="number" fullWidth sx={{ my: 1 }} inputProps={{ min: 0, max: 51 }} value={videoQuality} onChange={e => setVideoQuality(e.target.value)} />
                    <FormControl fullWidth sx={{ my: 1 }}>
                      <InputLabel>Audio Encoder</InputLabel>
                      <Select value={audioEncoder} label="Audio Encoder" onChange={e => setAudioEncoder(e.target.value)}>
                        <MenuItem value="av_aac">av_aac</MenuItem>
                        <MenuItem value="ac3">ac3</MenuItem>
                        <MenuItem value="mp3">mp3</MenuItem>
                        <MenuItem value="opus">opus</MenuItem>
                        <MenuItem value="vorbis">vorbis</MenuItem>
                        <MenuItem value="flac16">flac16</MenuItem>
                        <MenuItem value="flac24">flac24</MenuItem>
                      </Select>
                    </FormControl>
                    <TextField label="Audio Bitrate (kbps)" type="number" fullWidth sx={{ my: 1 }} inputProps={{ min: 32, max: 512 }} value={audioBitrate} onChange={e => setAudioBitrate(e.target.value)} />
                    <TextField label="Subtitle Tracks (e.g. 1,2)" fullWidth sx={{ my: 1 }} value={subtitleTracks} onChange={e => setSubtitleTracks(e.target.value)} />
                    <FormControl fullWidth sx={{ my: 1 }}>
                      <InputLabel>Output Format</InputLabel>
                      <Select value={outputExt} label="Output Format" onChange={e => setOutputExt(e.target.value)}>
                        <MenuItem value="mp4">mp4</MenuItem>
                        <MenuItem value="mkv">mkv</MenuItem>
                        <MenuItem value="webm">webm</MenuItem>
                      </Select>
                    </FormControl>
                    <TextField label="Extra HandBrakeCLI Args" fullWidth sx={{ my: 1 }} value={extraOptions} onChange={e => setExtraOptions(e.target.value)} placeholder="e.g. --crop 0:0:0:0 --deinterlace" />
                  </>
                )}
                {processor === 'ffmpeg' && (
                  <>
                    <FormControl fullWidth sx={{ my: 1 }}>
                      <InputLabel>Video Encoder</InputLabel>
                      <Select value={ffmpegVideoEncoder} label="Video Encoder" onChange={e => setFfmpegVideoEncoder(e.target.value)}>
                        <MenuItem value="libx264">libx264 (CPU)</MenuItem>
                        <MenuItem value="libx265">libx265 (CPU)</MenuItem>
                        <MenuItem value="h264_nvenc">h264_nvenc (NVIDIA GPU)</MenuItem>
                        <MenuItem value="hevc_nvenc">hevc_nvenc (NVIDIA GPU)</MenuItem>
                      </Select>
                    </FormControl>
                    <TextField label="CRF (Quality)" type="number" fullWidth sx={{ my: 1 }} inputProps={{ min: 0, max: 51 }} value={ffmpegCRF} onChange={e => setFfmpegCRF(e.target.value)} />
                    <TextField label="Video Bitrate (kbps)" type="number" fullWidth sx={{ my: 1 }} value={ffmpegVideoBitrate} onChange={e => setFfmpegVideoBitrate(e.target.value)} />
                    <FormControl fullWidth sx={{ my: 1 }}>
                      <InputLabel>Audio Encoder</InputLabel>
                      <Select value={ffmpegAudioEncoder} label="Audio Encoder" onChange={e => setFfmpegAudioEncoder(e.target.value)}>
                        <MenuItem value="aac">AAC</MenuItem>
                        <MenuItem value="mp3">MP3</MenuItem>
                        <MenuItem value="ac3">AC3</MenuItem>
                        <MenuItem value="flac">FLAC</MenuItem>
                      </Select>
                    </FormControl>
                    <TextField label="Audio Bitrate (kbps)" type="number" fullWidth sx={{ my: 1 }} value={ffmpegAudioBitrate} onChange={e => setFfmpegAudioBitrate(e.target.value)} />
                    <FormControl fullWidth sx={{ my: 1 }}>
                      <InputLabel>Output Format</InputLabel>
                      <Select value={ffmpegOutputExt} label="Output Format" onChange={e => setFfmpegOutputExt(e.target.value)}>
                        <MenuItem value="mp4">mp4</MenuItem>
                        <MenuItem value="mkv">mkv</MenuItem>
                        <MenuItem value="webm">webm</MenuItem>
                      </Select>
                    </FormControl>
                    <TextField label="Extra FFmpeg Args" fullWidth sx={{ my: 1 }} value={ffmpegOptions} onChange={e => setFfmpegOptions(e.target.value)} placeholder="e.g. -vf scale=1280:720" />
                  </>
                )}
              </CardContent>
              <CardActions>
                <Button startIcon={<PlayCircleOutlineIcon />} onClick={() => handleProcess(v)} disabled={processing} variant="contained" color="secondary">
                  {processing ? 'Processing...' : 'Process'}
                </Button>
                <Button color="error" onClick={() => handleDeleteUpload(v)} variant="outlined">Delete</Button>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Show all active jobs with progress and stop button */}
      {Object.entries(jobs).length > 0 && (
        <Box sx={{ mt: 4 }}>
          <Typography variant="h6">Active Jobs</Typography>
          {Object.entries(jobs).map(([id, job]) => (
            <Box key={id} sx={{ mb: 2, p: 2, border: '1px solid #eee', borderRadius: 2 }}>
              <Typography variant="subtitle2">{job.filename} → {job.output}</Typography>
              <Typography>Status: {job.status}</Typography>
              <LinearProgress variant="determinate" value={typeof job.progress === 'number' ? job.progress : 0} sx={{ my: 1 }} />
              <Typography variant="body2">
                {processor === 'ffmpeg' && job.progress && typeof job.progress === 'string' ? `Time: ${job.progress}` : `Progress: ${typeof job.progress === 'number' ? `${job.progress}%` : (job.progress ? job.progress : '0%')}`}
              </Typography>
              {job.status === 'processing' && processor === 'handbrake' && (
                <>
                  <Typography variant="body2">FPS: {job.fps ?? '-'}</Typography>
                  <Typography variant="body2">Avg FPS: {job.avgFps ?? '-'}</Typography>
                  <Typography variant="body2">ETA: {job.eta ?? '-'}</Typography>
                </>
              )}
              <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                {job.status === 'processing' && job.pid && (
                  <Button color="error" onClick={() => handleStopJob(id)} variant="outlined">Stop</Button>
                )}
                <Button color="error" onClick={() => handleDeleteJob(id)} variant="outlined">Delete</Button>
              </Box>
            </Box>
          ))}
        </Box>
      )}

      <Typography variant="h5" sx={{ mt: 4, mb: 2 }}>Processed Videos</Typography>
      <Grid container spacing={2}>
        {processed.map(v => (
          <Grid item xs={12} sm={6} md={4} key={v}>
            <Card>
              <CardContent>
                <Typography variant="subtitle1" noWrap>{v}</Typography>
                <Box sx={{ display: 'flex', justifyContent: 'center', my: 1 }}>
                  <img src={`${API}/processed-thumbnail/${v}`} alt="thumbnail" style={{width: 180, height: 100, objectFit: 'cover', borderRadius: 4}} onError={e => e.target.style.display='none'} />
                </Box>
              </CardContent>
              <CardActions>
                <Button startIcon={<DownloadIcon />} href={`${API}/download/${v}`} variant="outlined" color="primary">
                  Download
                </Button>
                <Button color="error" onClick={() => handleDeleteProcessed(v)} variant="outlined">Delete</Button>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>
      {/* System resource usage */}
      {sysinfo && (
        <Box sx={{ mt: 4, mb: 2, p: 2, border: '1px solid #eee', borderRadius: 2 }}>
          <Typography variant="h6">System Resource Usage</Typography>
          <Typography>CPU: {sysinfo.cpu?.toFixed(1)}%</Typography>
          <Typography>Memory: {((sysinfo.memory?.used || 0) / 1024 / 1024).toFixed(1)} MB / {((sysinfo.memory?.total || 0) / 1024 / 1024).toFixed(1)} MB</Typography>
          {sysinfo.disk && sysinfo.disk.map((d, i) => (
            <Typography key={i}>Disk {d.fs}: {((d.used || 0) / 1024 / 1024 / 1024).toFixed(2)} GB / {((d.size || 0) / 1024 / 1024 / 1024).toFixed(2)} GB</Typography>
          ))}
          {sysinfo.gpu && sysinfo.gpu.map((g, i) => (
            <Typography key={i}>GPU {g.name}: {g.utilization ? g.utilization + '%' : 'N/A'} | VRAM: {g.memoryUsed || 0} / {g.memoryTotal || 0} MB</Typography>
          ))}
        </Box>
      )}

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar({ ...snackbar, open: false })}>
        <Alert onClose={() => setSnackbar({ ...snackbar, open: false })} severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Container>
  );
}

export default App;
