import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './android.css'
import { initAndroidClass } from './utils/androidPlatform'
import App from './App.jsx'

initAndroidClass()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
