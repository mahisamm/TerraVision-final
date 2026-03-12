# TerraVision — AI Satellite Land Analyzer

TerraVision is a browser-based demo that simulates a full satellite image analysis pipeline: upload an image, normalize it, segment land cover, and inspect analytics with charts, confidence scores, and exportable feature data.

## Features

- **Drag & drop image upload** (JPG/PNG)
- **Step-by-step processing pipeline** visualization
- **Segmentation map** with interactive pixel inspection
- **Analytics dashboard** with Recharts pie charts
- **Simulated classification** with confidence and confusion matrix
- **Export dataset** as CSV or ARFF

## Getting Started

```bash
npm install
npm run dev -- --host 0.0.0.0 --port 8000
```

Open http://localhost:8000 in your browser.

## Notes

This project is designed for demonstrations and does not require external ML services. All pixel analysis and classification are handled locally in the browser.

