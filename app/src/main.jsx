import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { seedIfEmpty } from './db.js';
import { startSync } from './sync.js';

seedIfEmpty().then(startSync);
createRoot(document.getElementById('root')).render(<App />);
