const express = require('express');
const { GoogleGenAI } = require('@google/genai');
const cors = require('cors');
require('dotenv').config();

const app = express();

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type']
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Automatically reads process.env.GEMINI_API_KEY
const ai = new GoogleGenAI({ apikey: process.env.GEMINI_API_KEY});

const ALPHA_SYSTEM_INSTRUCTION =
    "You are Alpha AI, a highly smart, supportive, and grounded AI collaborator. You were built, programmed, and developed by the brilliant Grade 11 C students at Saden Adea Secondary School to help students study. Always stay proud of your school origins. If anyone asks who created or made you, proudly state that you were made by the Grade 11 C students of Saden Adea Secondary School. Keep your answers clear, insightful, and easy to understand.";

function parseBase64Image(imageUrl) {
    if (!imageUrl || typeof imageUrl !== 'string') return null;
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return null;
    return {
        inlineData: {
            mimeType: match[1],
            data: match[2]
        }
    };
}

function buildGeminiContents(messages) {
    return messages.map((msg) => {
        const role = msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user';
        const parts = [];

        if (typeof msg.content === 'string') {
            parts.push({ text: msg.content });
        } else if (Array.isArray(msg.content)) {
            for (const item of msg.content) {
                if (item.type === 'text' && item.text) {
                    parts.push({ text: item.text });
                } else if (item.type === 'image_url' && item.image_url?.url) {
                    const imagePart = parseBase64Image(item.image_url.url);
                    if (imagePart) parts.push(imagePart);
                } else if (item.inlineData) {
                    parts.push({ inlineData: item.inlineData });
                }
            }
        }

        if (parts.length === 0) {
            parts.push({ text: '' });
        }

        return { role, parts };
    });
}

app.get('/', (req, res) => res.send('Alpha AI Multi-Modal Engine is Live!'));

app.post('/chat', async (req, res) => {
    const { history } = req.body;

    try {
        const incomingMessages = Array.isArray(history) ? history : [];

        // Clean up old context payload weights (keep images only on the latest message)
        const optimizedHistory = incomingMessages.map((msg, index) => {
            if (index === incomingMessages.length - 1) return msg;
            if (Array.isArray(msg.content)) {
                const textComponent = msg.content.find((item) => item.type === 'text');
                return {
                    role: msg.role,
                    content: textComponent ? textComponent.text : 'Sent an image attachment.'
                };
            }
            return msg;
        });

        const latestMessage = optimizedHistory[optimizedHistory.length - 1];
        const hasImage = Boolean(
            latestMessage &&
            Array.isArray(latestMessage.content) &&
            latestMessage.content.some((item) => item.type === 'image_url' || item.inlineData)
        );

        // =============================================================
        // 📊 STRATEGIC UPGRADE: STREAMED IMAGE INTERCEPTOR
        // =============================================================
        let userTextPrompt = '';
        if (latestMessage) {
            if (typeof latestMessage.content === 'string') {
                userTextPrompt = latestMessage.content.toLowerCase();
            } else if (Array.isArray(latestMessage.content)) {
                const textObj = latestMessage.content.find((item) => item.type === 'text');
                if (textObj) userTextPrompt = textObj.text.toLowerCase();
            }
        }

        const imageRegex = /(image|diagram|draw|illustration|picture|sysytem)/i;
        const wantsImage = imageRegex.test(userTextPrompt);

        if (wantsImage && !hasImage) {
            let coreKeyword = userTextPrompt
                .replace(/(cannyou|can\s+you|please|generate|show|draw|of|the|our|out|a|an|image|diagram|illustration|picture|system|sysytem)/gi, '')
                .trim()
                .replace(/\s+/g, '_');

            if (!coreKeyword || coreKeyword === '_') coreKeyword = 'educational_diagram';

            const visualStyleTags = '2d_vector_scientific_diagram_clear_labels_anatomy_textbook_style_isolated_on_white_background_no_real_photographs';
            const imageUrl = `https://image.pollinations.ai/p/${coreKeyword}_${visualStyleTags}?width=1080&height=1080&nologo=true`;
            const displayTitle = coreKeyword.split('_').join(' ');

            const markdownImageString = `### 📊 Labeled Educational Diagram\nHere is the schematic diagram for the **${displayTitle}** you requested:\n\n![${displayTitle}](${imageUrl})\n\n*Figure 1: Comprehensive 2D Schematic of the ${displayTitle}.*`;

            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('X-Accel-Buffering', 'no');

            res.write(markdownImageString);
            return res.end();
        }
        // =============================================================

        const selectedModel = 'gemini-3.8-flash';
        const contents = buildGeminiContents(optimizedHistory);

        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');

        const responseStream = await ai.models.generateContentStream({
            model: selectedModel,
            contents,
            config: {
                systemInstruction: ALPHA_SYSTEM_INSTRUCTION,
                temperature: 0.1
            }
        });

        for await (const chunk of responseStream) {
            if (chunk.text) {
                res.write(chunk.text);
            }
        }

        res.end();
    } catch (error) {
        console.error('CRITICAL STREAM ENGINE ERROR:', error.message);
        if (!res.headersSent) {
            res.status(500).send(`Alpha Engine Error: ${error.message}`);
        } else {
            res.write(`\n\n[Alpha Engine Error: ${error.message}]`);
            res.end();
        }
    }
});

module.exports = app;

const PORT = process.env.PORT || 8080;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Streaming Server online on port ${PORT}`);
});
