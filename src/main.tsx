import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles/tokens.css'
import './styles/base.css'
import './styles/home.css'
import './styles/editor.css'
import './styles/dialogs.css'
import { App } from './App'

const container = document.getElementById('root')
if (!container) throw new Error('Root element is missing')

createRoot(container).render(<App />)
