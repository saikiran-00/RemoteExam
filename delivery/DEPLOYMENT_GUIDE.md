# RemoteExam — Centralized Backend Deployment Guide

## Option A: Local Laptop Server (Same-Wi-Fi Testing)
1. Find laptop IPv4 address: `ipconfig` (e.g., `192.168.1.50`).
2. Start backend: `cd backend; npm start` (listens on port `5000`).
3. Allow TCP port `5000` on Private networks in Windows Defender Firewall.
4. Build frontend with `VITE_API_URL=http://192.168.1.50:5000/api`.

## Option B: Secure Temporary Tunnel
- Use an HTTPS tunnel (e.g., Cloudflare Tunnel / ngrok) pointing to `http://localhost:5000` for remote demos with camera access.

## Option C: Persistent Cloud-Hosted Backend
- Deploy `backend/` to a VPS/PaaS with persistent disk storage for `backend/data/remoteexam.db`, HTTPS reverse proxy (Nginx/Caddy) with SSE buffering disabled (`proxy_buffering off;`), and strong `JWT_SECRET`.
