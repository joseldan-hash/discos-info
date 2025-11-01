// Este archivo debe guardarse como /api/metadata.js en el repositorio de Vercel.
// Vercel lo detectará como una Función Serverless para la ruta /api/metadata

const fetch = require('node-fetch');

// *****************************************************************
// LAS CLAVES FUERON ELIMINADAS. AHORA SE LEEN DE LAS VARIABLES DE ENTORNO.
// DEBES CONFIGURAR ESTAS CLAVES EN EL PANEL DE VERCEL:
// 1. GEMINI_API_KEY
// 2. DISCOGS_TOKEN
// *****************************************************************
const GEMINI_API_KEY = process.env.GEMINI_API_KEY; 
const DISCOGS_USER_AGENT = "AlbumMetadataApp/1.0"; // User-Agent no es secreto, se mantiene.
const DISCOGS_TOKEN = process.env.DISCOGS_TOKEN; 

// --- Funciones de Asistencia ---

async function generateAlbumText(userQuery, systemInstruction) {
    if (!GEMINI_API_KEY) {
        throw new Error("Clave Gemini no configurada en Vercel.");
    }
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${GEMINI_API_KEY}`;
    
    const payload = {
        contents: [{ parts: [{ text: userQuery }] }],
        tools: [{ "google_search": {} }], 
        systemInstruction: {
            parts: [{ text: systemInstruction }]
        },
    };
    
    const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "No se generó contenido.";
    return text.replace(/\[PORTADA_URL:.*?\]/g, '').trim();
}

async function getDiscogsCover(artist, album) {
    if (!DISCOGS_TOKEN) {
        console.warn("Token de Discogs no configurado en Vercel.");
        return null; // Permitimos que el sitio funcione sin portada si el token no está
    }
    const discogsUrl = `https://api.discogs.com/database/search?q=${encodeURIComponent(artist)}%20${encodeURIComponent(album)}&type=release&per_page=1`;
    
    try {
        const response = await fetch(discogsUrl, {
            headers: {
                'User-Agent': DISCOGS_USER_AGENT,
                'Authorization': `Discogs token=${DISCOGS_TOKEN}`
            }
        });
        
        if (!response.ok) {
            console.error(`Discogs API Error: ${response.status} - ${response.statusText}`);
            return null;
        }

        const data = await response.json();
        const release = data.results?.[0];
        
        return release ? release.cover_image : null; 
        
    } catch (error) {
        console.error("Error al llamar a Discogs:", error);
        return null;
    }
}


// El manejador principal para la función Serverless de Vercel
module.exports = async (req, res) => {
    // Vercel usa req.query para los parámetros de la URL
    const { artist, album } = req.query;

    if (!artist || !album) {
        return res.status(400).json({ error: "Faltan los parámetros 'artist' y 'album'." });
    }

    try {
        const coverUrl = await getDiscogsCover(artist, album);

        // INSTRUCCIÓN GEMINI:
        const systemInstruction = "Actúa como un experto en música y proporciona un resumen conciso y detallado de un álbum. Enfócate en la fecha de lanzamiento, géneros principales, el productor, el ilustrador de la portada, los músicos principales, y la lista completa de canciones. **Para la lista de canciones, encierra siempre los nombres de los compositores en el formato [COMPOSER:Nombre del Compositor(es)].**";
        
        const summaryText = await generateAlbumText(`Busca metadatos para el álbum "${album}" de "${artist}".`, systemInstruction);
        
        // El estado HTTP por defecto es 200 (OK)
        res.json({
            artist: artist,
            album: album,
            cover: coverUrl, 
            summary: summaryText
        });

    } catch (error) {
        console.error("Error en la API de metadatos:", error);
        res.status(500).json({ error: error.message || "Ocurrió un error en el servidor al procesar la solicitud." });
    }
};