import os
import sys
import io
import math
import urllib.request
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw, ImageFont

OUTPUT_DIR = r"C:\Users\Arco\Desktop\arco\indoor\screentinker\frontend\assets\spots"
os.makedirs(OUTPUT_DIR, exist_ok=True)

def get_fonts():
    try:
        font_bold_lg = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 26)
        font_bold_md = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 19)
        font_bold_sm = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 14)
        font_reg_sm = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 13)
        font_badge = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 12)
        font_badge_bold = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 13)
    except:
        font_bold_lg = ImageFont.load_default()
        font_bold_md = ImageFont.load_default()
        font_bold_sm = ImageFont.load_default()
        font_reg_sm = ImageFont.load_default()
        font_badge = ImageFont.load_default()
        font_badge_bold = ImageFont.load_default()
    return font_bold_lg, font_bold_md, font_bold_sm, font_reg_sm, font_badge, font_badge_bold

def download_image(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return Image.open(io.BytesIO(resp.read())).convert("RGBA")

def create_badge(text, bg_color, text_color=(255, 255, 255), border_color=None):
    _, _, _, _, font_badge, font_badge_bold = get_fonts()
    dummy_draw = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    bbox = dummy_draw.textbbox((0, 0), text, font=font_badge_bold)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    
    pad_x, pad_y = 10, 5
    w = tw + pad_x * 2
    h = th + pad_y * 2
    
    badge = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(badge)
    draw.rounded_rectangle([0, 0, w - 1, h - 1], radius=h//2, fill=bg_color, outline=border_color, width=1)
    draw.text((pad_x, pad_y - 1), text, fill=text_color, font=font_badge_bold)
    return badge

def build_spot_card(raw_img, title, subtitle, badge_text, accent_color, tag_text=None, price_tag=None):
    font_bold_lg, font_bold_md, font_bold_sm, font_reg_sm, font_badge, _ = get_fonts()
    w, h = 600, 360
    
    # Crop to aspect ratio 600:360 (5:3)
    rw, rh = raw_img.size
    target_aspect = w / h
    current_aspect = rw / rh
    if current_aspect > target_aspect:
        new_w = int(rh * target_aspect)
        left = (rw - new_w) // 2
        raw_img = raw_img.crop((left, 0, left + new_w, rh))
    else:
        new_h = int(rw / target_aspect)
        top = (rh - new_h) // 2
        raw_img = raw_img.crop((0, top, rw, top + new_h))
        
    img = raw_img.resize((w, h), Image.Resampling.LANCZOS).convert("RGBA")
    
    # Cinematic color contrast
    enhancer = ImageEnhance.Contrast(img)
    img = enhancer.enhance(1.15)
    enhancer = ImageEnhance.Color(img)
    img = enhancer.enhance(1.1)
    
    # Gradient overlay: dark on left & bottom for text legibility
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    
    # Left vignette
    for x in range(int(w * 0.55)):
        factor = 1.0 - (x / (w * 0.55))
        alpha = int(170 * (factor ** 1.2))
        draw.line([(x, 0), (x, h)], fill=(15, 23, 42, alpha))
        
    # Bottom vignette
    for y in range(int(h * 0.4), h):
        factor = (y - h * 0.4) / (h * 0.6)
        alpha = int(210 * (factor ** 1.3))
        draw.line([(0, y), (w, y)], fill=(15, 23, 42, alpha))
        
    img = Image.alpha_composite(img, overlay)
    
    # Top badges
    if badge_text:
        badge = create_badge(badge_text, bg_color=(*accent_color, 240), text_color=(255, 255, 255))
        img.paste(badge, (w - badge.width - 14, 14), badge)
        
    if tag_text:
        tag = create_badge(tag_text, bg_color=(15, 23, 42, 220), text_color=(241, 245, 249), border_color=(*accent_color, 160))
        img.paste(tag, (14, 14), tag)
        
    if price_tag:
        price_b = create_badge(price_tag, bg_color=(0, 0, 0, 210), text_color=(*accent_color,), border_color=(*accent_color, 180))
        img.paste(price_b, (w - price_b.width - 14, h - price_b.height - 14), price_b)

    # Rounded decorative corner border
    border_overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(border_overlay)
    bdraw.rounded_rectangle([2, 2, w - 3, h - 3], radius=14, outline=(*accent_color, 130), width=2)
    img = Image.alpha_composite(img, border_overlay)
    
    return img

print("Downloading spot sources and building images...")

spots_data = [
    {
        "id": "spot-burger",
        "url": "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=900&auto=format&fit=crop&q=80",
        "title": "SMASH BURGER ANGUS",
        "subtitle": "2x Blend Angus 160g no Brioche",
        "badge": "⭐ MAIS PEDIDO",
        "tag": "🍔 GASTRONOMIA",
        "price": "R$ 32,90",
        "accent": (234, 88, 12)  # #EA580C
    },
    {
        "id": "spot-fitness",
        "url": "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=900&auto=format&fit=crop&q=80",
        "title": "PLANO VIP FITNESS",
        "subtitle": "Musculação + Natação + Aulas",
        "badge": "🔥 50% OFF",
        "tag": "💪 SAÚDE & TREINO",
        "price": "R$ 89,90/mês",
        "accent": (16, 185, 129)  # #10B981
    },
    {
        "id": "spot-barber",
        "url": "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=900&auto=format&fit=crop&q=80",
        "title": "CORTE & BARBOTERAPIA",
        "subtitle": "Toalha Quente + Chopp Artesanal",
        "badge": "💈 COMBO VIP",
        "tag": "✂️ ESTILO",
        "price": "R$ 65,00",
        "accent": (245, 158, 11)  # #F59E0B
    },
    {
        "id": "spot-dental",
        "url": "https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?w=900&auto=format&fit=crop&q=80",
        "title": "ALINHADORES INVISÍVEIS",
        "subtitle": "Tecnologia 3D sem moldes",
        "badge": "✨ SCANNER 3D",
        "tag": "🦷 ESTÉTICA",
        "price": "12x S/ Juros",
        "accent": (6, 182, 212)  # #06B6D4
    },
    {
        "id": "spot-anuncie",
        "url": "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=900&auto=format&fit=crop&q=80",
        "title": "SUA MARCA NESTA TELA",
        "subtitle": "+12.000 Pessoas/Mês Neste Ponto",
        "badge": "📢 REDE ARCO INDOOR",
        "tag": "🎯 IMPACTO DOOH",
        "price": "R$ 100,00/mês",
        "accent": (249, 115, 22)  # #F97316
    }
]

saved_images = {}

for s in spots_data:
    try:
        print(f"Processing {s['id']}...")
        raw = download_image(s["url"])
        card = build_spot_card(
            raw,
            title=s["title"],
            subtitle=s["subtitle"],
            badge_text=s["badge"],
            accent_color=s["accent"],
            tag_text=s["tag"],
            price_tag=s["price"]
        )
        
        # Save as WebP
        webp_path = os.path.join(OUTPUT_DIR, f"{s['id']}.webp")
        card.convert("RGB").save(webp_path, "WEBP", quality=85)
        print(f"Saved {webp_path} ({os.path.getsize(webp_path)} bytes)")
        
        # Save as JPG fallback
        jpg_path = os.path.join(OUTPUT_DIR, f"{s['id']}.jpg")
        card.convert("RGB").save(jpg_path, "JPEG", quality=85)
        
        saved_images[s["id"]] = card
    except Exception as e:
        print(f"Error on {s['id']}: {e}")

# Now build high-impact Animated GIF for Spot 5 ("Sua Empresa Nesta Tela" / Anuncie Aqui)
print("Building Animated GIF for Spot 5: Anuncie Aqui / Rede Arco Indoor...")
try:
    card_anuncie = saved_images.get("spot-anuncie")
    if card_anuncie:
        frames = []
        w, h = 480, 288
        base = card_anuncie.resize((w, h), Image.Resampling.LANCZOS)
        _, font_bold_md, font_bold_sm, _, font_badge, _ = get_fonts()
        
        num_frames = 24
        for i in range(num_frames):
            frame = base.copy().convert("RGBA")
            fdraw = ImageDraw.Draw(frame)
            phase = (i / num_frames) * 2 * math.pi
            
            # 1. Pulsing Neon Border
            pulse_alpha = int(120 + 80 * math.sin(phase))
            fdraw.rounded_rectangle([2, 2, w - 3, h - 3], radius=12, outline=(249, 115, 22, pulse_alpha), width=2)
            
            # 2. Scanning light ray / radar sweep
            sweep_x = int((i / num_frames) * (w + 100)) - 50
            if -50 <= sweep_x <= w + 50:
                glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                gdraw = ImageDraw.Draw(glow)
                gdraw.line([(sweep_x, 0), (sweep_x + 30, h)], fill=(255, 255, 255, 45), width=20)
                gdraw.line([(sweep_x + 10, 0), (sweep_x + 20, h)], fill=(255, 255, 255, 80), width=6)
                frame = Image.alpha_composite(frame, glow)
                
            # 3. Flashing "AO VIVO / ATIVAÇÃO IMEDIATA" pill
            if (i % 8) < 5:
                live_badge = create_badge("🔴 AO VIVO NO PONTO", bg_color=(220, 38, 38, 230), text_color=(255, 255, 255))
            else:
                live_badge = create_badge("⚡ ALTO IMPACTO", bg_color=(249, 115, 22, 230), text_color=(255, 255, 255))
            frame.paste(live_badge, (w - live_badge.width - 12, 12), live_badge)
            
            # 4. Animated Impact metric highlight
            metric_text = "⚡ +12.000 CLIENTES/MÊS"
            m_badge = create_badge(metric_text, bg_color=(15, 23, 42, 230), text_color=(251, 146, 60), border_color=(249, 115, 22, 180))
            frame.paste(m_badge, (12, h - m_badge.height - 12), m_badge)
            
            frames.append(frame.convert("RGB"))
            
        gif_path = os.path.join(OUTPUT_DIR, "spot-anuncie.gif")
        frames[0].save(
            gif_path,
            save_all=True,
            append_images=frames[1:],
            optimize=True,
            duration=90,
            loop=0
        )
        print(f"Saved {gif_path} ({os.path.getsize(gif_path)} bytes)")
except Exception as e:
    print(f"Error creating animated GIF: {e}")

# Also build an animated GIF for Burger
print("Building Animated GIF for Spot 1: Smash Burger...")
try:
    card_burger = saved_images.get("spot-burger")
    if card_burger:
        frames = []
        w, h = 480, 288
        base = card_burger.resize((w, h), Image.Resampling.LANCZOS)
        num_frames = 20
        for i in range(num_frames):
            frame = base.copy().convert("RGBA")
            phase = (i / num_frames) * 2 * math.pi
            
            # Floating steam / glow effect
            glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            gdraw = ImageDraw.Draw(glow)
            
            # Subtle floating badge
            float_y = int(math.sin(phase) * 3)
            badge_promo = create_badge("🔥 COMBO DUPLO R$ 32,90", bg_color=(234, 88, 12, 240), text_color=(255, 255, 255))
            frame.paste(badge_promo, (12, 12 + float_y), badge_promo)
            
            # Subtitle pulse
            sweep_x = int((i / num_frames) * (w + 80)) - 40
            gdraw.line([(sweep_x, 0), (sweep_x + 25, h)], fill=(255, 200, 100, 35), width=15)
            frame = Image.alpha_composite(frame, glow)
            
            frames.append(frame.convert("RGB"))
            
        b_gif_path = os.path.join(OUTPUT_DIR, "spot-burger.gif")
        frames[0].save(
            b_gif_path,
            save_all=True,
            append_images=frames[1:],
            optimize=True,
            duration=100,
            loop=0
        )
        print(f"Saved {b_gif_path} ({os.path.getsize(b_gif_path)} bytes)")
except Exception as e:
    print(f"Error creating burger GIF: {e}")

print("All spots created successfully!")
