# HandBrake Server MVP

This project provides a web interface to process videos using HandBrakeCLI.

## Features
- Upload video files
- List uploaded and processed videos
- Select encoding options (preset, format, etc.)
- Start HandBrake jobs
- View job progress/status
- Download processed videos

## Tech Stack
- Backend: Node.js (Express)
- Frontend: React
- Video processing: HandBrakeCLI (must be installed on the server)

## Getting Started

### Backend
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   node index.js
   ```

### Frontend
1. Install dependencies:
   ```bash
   cd frontend
   npm install
   ```
2. Start the React app:
   ```bash
   npm start
   ```

### Requirements
- Node.js
- HandBrakeCLI installed and available in PATH

---
This is an MVP. Contributions and improvements are welcome!
