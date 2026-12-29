import '@fontsource-variable/archivo/wdth.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startGuide } from './guide'
import { loadProject, startAutosave } from './persist'
import './styles.css'

await loadProject()
startAutosave()
startGuide()
createRoot(document.getElementById('root')!).render(<App />)
