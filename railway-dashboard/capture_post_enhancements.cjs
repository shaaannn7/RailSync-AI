const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = '/home/shan/.gemini/antigravity/brain/93981c2f-a255-424c-b5aa-5edda666f209/screenshots_post';
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

(async () => {
  console.log('Launching browser for post-enhancement screenshot capture ...');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  console.log('1. Capturing English View with Executive Exporter Dropdown ...');
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.click('button:has-text("Export Executive Report")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, '01_exporter_dropdown_en.png') });
  await page.keyboard.press('Escape');

  console.log('2. Switching to Hindi Language Mode ...');
  await page.click('button:has-text("हिन्दी")');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, '02_hindi_language_dashboard.png') });

  console.log('3. Capturing Interactive Gantt Rescheduling & Collision Warning ...');
  await page.hover('.gantt-bar-wrap');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, '03_gantt_reschedule_tooltip.png') });

  console.log('4. Capturing Split View with Real-Time Moving Train Radar ...');
  await page.click('.view-mode-btn:has-text("स्प्लिट"), .view-mode-btn:has-text("Split")', { force: true });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(outDir, '04_split_view_train_radar.png') });

  console.log('5. Capturing Full Network Map with Moving Train Radar ...');
  await page.click('.nav-item:has-text("मानचित्र"), .nav-item:has-text("Map")', { force: true });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(outDir, '05_network_map_train_radar.png') });

  console.log('Post-enhancement screenshots captured successfully!');
  await browser.close();
})();
