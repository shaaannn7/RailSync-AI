const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = '/home/shan/.gemini/antigravity/brain/93981c2f-a255-424c-b5aa-5edda666f209/screenshots';
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

(async () => {
  console.log('Launching browser for comprehensive app screenshot capture ...');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  console.log('1. Navigating to Gantt Matrix View ...');
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, '01_gantt_matrix_view.png') });

  console.log('2. Capturing Split View ...');
  await page.click('button:has-text("Split View")');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, '02_split_view.png') });

  console.log('3. Capturing Table View ...');
  await page.click('button:has-text("Table")');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, '03_table_view.png') });

  console.log('4. Capturing Full Network Map View ...');
  await page.click('button:has-text("Network map")');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(outDir, '04_network_map_view.png') });

  console.log('5. Returning to War Room & Capturing Notifications ...');
  await page.click('button:has-text("Live war room")');
  await page.waitForTimeout(1000);
  await page.click('button[aria-label="Notifications"]');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, '05_notifications_popover.png') });
  await page.click('button[aria-label="Notifications"]'); // Close popover
  await page.waitForTimeout(500);

  console.log('6. Capturing Settings / Configuration Modal ...');
  await page.click('button:has-text("Configuration")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, '06_settings_modal.png') });
  await page.click('button[aria-label="Close settings"]');
  await page.waitForTimeout(500);

  console.log('7. Simulating Delay State ...');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.click('button:has-text("Simulate Train Delay")', { force: true });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, '07_simulated_delay_state.png') });

  console.log('All 7 app view screenshots captured successfully!');
  await browser.close();
})();
