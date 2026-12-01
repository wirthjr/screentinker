import os
import sys
import io
import math
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw, ImageFont

OUTPUT_DIR = r"C:\Users\Arco\Desktop\arco\indoor\screentinker\frontend\assets\spots"

def get_fonts():
    try:
        font_bold_md = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 18)
        font_badge_bold = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 12)
    except:
        font_bold_md = ImageFont.load_default()
        font_badge_bold = ImageFont.load_default()
    return font_bold_md, font_badge_bold

def create_badge(text, bg_color, text_color=(255, 255, 255), border_color=None):
    _, font_badge_bold = get_fonts()
    dummy_draw = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    bbox = dummy_draw.textbbox((0, 0), text, font=font_badge_bold)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    
    pad_x, pad_y = 8, 4
    w = tw + pad_x * 2
    h = th + pad_y * 2
    
    badge = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(badge)
    draw.rounded_rectangle([0, 0, w - 1, h - 1], radius=h//2, fill=bg_color, outline=border_color, width=1)
    draw.text((pad_x, pad_y - 1), text, fill=text_color, font=font_badge_bold)
    return badge

def build_compact_gif(spot_id, badge1, badge2, accent_rgb, effect_type="sweep"):
    webp_path = os.path.join(OUTPUT_DIR, f"{spot_id}.webp")
    if not os.path.exists(webp_path):
        print(f"File {webp_path} does not exist")
        return
        
    card = Image.open(webp_path).convert("RGBA")
    w, h = 420, 252  # Compact size: ultra-sharp in TV preview and lightweight ~300-450KB
    base = card.resize((w, h), Image.Resampling.LANCZOS)
    
    frames = []
    num_frames = 16  # 16 frames @ 100ms = 1.6s smooth loop
    
    for i in range(num_frames):
        frame = base.copy()
        fdraw = ImageDraw.Draw(frame)
        phase = (i / num_frames) * 2 * math.pi
        
        # 1. Pulsing border
        pulse = int(120 + 80 * math.sin(phase))
        fdraw.rounded_rectangle([2, 2, w - 3, h - 3], radius=10, outline=(*accent_rgb, pulse), width=2)
        
        # 2. Dynamic light sweep / shine across image
        sweep_x = int((i / num_frames) * (w + 120)) - 60
        glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(glow)
        
        if effect_type == "sweep":
            gdraw.line([(sweep_x, 0), (sweep_x + 35, h)], fill=(255, 255, 255, 40), width=18)
            gdraw.line([(sweep_x + 12, 0), (sweep_x + 22, h)], fill=(255, 255, 255, 90), width=5)
        elif effect_type == "sparkle":
            # Sparkle beam
            gdraw.line([(sweep_x, 0), (sweep_x + 25, h)], fill=(*accent_rgb, 50), width=20)
            gdraw.line([(sweep_x + 8, 0), (sweep_x + 16, h)], fill=(255, 255, 255, 110), width=4)
        elif effect_type == "radar":
            # Scanning radar line
            gdraw.line([(sweep_x, 0), (sweep_x + 15, h)], fill=(249, 115, 22, 90), width=12)
            gdraw.line([(sweep_x + 5, 0), (sweep_x + 8, h)], fill=(255, 255, 255, 140), width=3)
            
        frame = Image.alpha_composite(frame, glow)
        
        # 3. Floating / pulsing badge
        float_y = int(math.sin(phase) * 2.5)
        b1 = create_badge(badge1, bg_color=(*accent_rgb, 235), text_color=(255, 255, 255))
        frame.paste(b1, (w - b1.width - 10, 10 + float_y), b1)
        
        # Alternate second badge
        if badge2:
            b2 = create_badge(badge2, bg_color=(15, 23, 42, 225), text_color=(241, 245, 249), border_color=(*accent_rgb, 180))
            frame.paste(b2, (10, h - b2.height - 10), b2)
            
        # Convert with adaptive palette for minimal file size
        rgb_frame = frame.convert("RGB")
        frames.append(rgb_frame)
        
    out_gif = os.path.join(OUTPUT_DIR, f"{spot_id}.gif")
    frames[0].save(
        out_gif,
        save_all=True,
        append_images=frames[1:],
        optimize=True,
        duration=100,
        loop=0
    )
    print(f"Created {out_gif} ({os.path.getsize(out_gif)} bytes)")

# Build GIFs for all 5 spots
spots_meta = [
    ("spot-burger", "🔥 MAIS PEDIDO", "🍟 COMBO R$ 32,90", (234, 88, 12), "sweep"),
    ("spot-fitness", "⚡ 50% OFF", "🏆 MATRÍCULA GRÁTIS", (16, 185, 129), "sparkle"),
    ("spot-barber", "💈 COMBO VIP", "🍺 CHOPP INCLUSO", (245, 158, 11), "sweep"),
    ("spot-dental", "✨ SCANNER 3D", "🦷 12x S/ JUROS", (6, 182, 212), "sparkle"),
    ("spot-anuncie", "🔴 AO VIVO", "⚡ +12.000 IMPACTOS/MÊS", (249, 115, 22), "radar"),
]

for sid, b1, b2, col, eff in spots_meta:
    build_compact_gif(sid, b1, b2, col, eff)

print("All compact GIFs generated successfully!")
