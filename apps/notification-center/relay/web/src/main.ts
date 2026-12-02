import App from './components/app'
import './styles.css'

const root = document.getElementById('app')
if (!root) throw new Error('Missing #app')
new App().render(root)
