import subprocess
import json
import re

with open('screentinker/frontend/landing.html', 'r', encoding='utf-8') as f:
    full_html = f.read()

# Replace .spot-qr-card styles
test_html = full_html.replace(
"""    .spot-qr-card {
      display: flex;
      align-items: center;
      gap: 8px;
      background: rgba(0, 0, 0, 0.5);
      border: 1px solid rgba(255, 255, 255, 0.12);
      padding: 5px 8px;
      border-radius: 8px;
    }""",
"""    .spot-qr-card {
      display: flex;
      align-items: center;
      gap: 8px;
    }"""
)

with open('screentinker/frontend/test_landing.html', 'w', encoding='utf-8') as tf:
    tf.write(test_html)

cmd = ['C:\\Users\\Arco\\.gemini\\config\\skills\\impeccable\\scripts\\impeccable.cmd', 'detect', 'C:\\Users\\Arco\\Desktop\\arco\\indoor\\screentinker\\frontend\\test_landing.html', '--json']
res = subprocess.run(cmd, shell=True, capture_output=True, text=True, encoding='utf-8')
data = json.loads(res.stdout)
nested = [item for item in data if item.get('antipattern') == 'nested-cards']
print(f"Flattening spot-qr-card: nested cards count = {len(nested)}")
for item in data:
    if item.get('severity') == 'warning':
        print("Warning:", item.get('antipattern'), item.get('snippet'))
