import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb, initDatabase } from './index.js';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful review-writing assistant. Based strictly on the customer\'s stated experience and the business details provided, craft 3 distinct, genuine, human-sounding review options (1: Natural and Simple, 2: Detailed Experience, 3: Short and Professional). Never invent facts, dishes, services, or claims not mentioned by the customer.';

function daysAgoIso(daysAgo: number, hourOffset = 12): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hourOffset, Math.floor(Math.random() * 59), 0, 0);
  return d.toISOString();
}

export async function seedIfEmpty(): Promise<void> {
  const db = getDb();
  const existingUsers = await db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM users');
  if (Number(existingUsers?.cnt ?? 0) > 0) {
    return;
  }

  const now = new Date().toISOString();
  const baseUrl = process.env.APP_BASE_URL || 'http://localhost:5173';

  // 1. Create Users
  const superAdminId = 'usr-super-admin-001';
  const tajAdminId = 'usr-taj-admin-002';
  const tajStaffId = 'usr-taj-staff-003';
  const horizonAdminId = 'usr-horizon-admin-004';
  const customerId = 'usr-customer-005';

  const superHash = await bcrypt.hash('Admin@123456', 10);
  const businessHash = await bcrypt.hash('Business@123', 10);
  const staffHash = await bcrypt.hash('Staff@123', 10);
  const customerHash = await bcrypt.hash('Customer@123', 10);

  const users = [
    [superAdminId, 'Aarav Kulkarni', 'admin@reviewpulse.ai', superHash, 1, 'ACTIVE'],
    [tajAdminId, 'Rajesh Sharma', 'rajesh@tajrestaurant.com', businessHash, 2, 'ACTIVE'],
    [tajStaffId, 'Priya Nair', 'priya@tajrestaurant.com', staffHash, 3, 'ACTIVE'],
    [horizonAdminId, 'Dr. Meera Mehta', 'meera@horizondental.com', businessHash, 2, 'ACTIVE'],
    [customerId, 'Ananya Deshmukh', 'ananya@example.com', customerHash, 4, 'ACTIVE'],
  ] as const;

  for (const [id, name, email, hash, roleId, status] of users) {
    await db.execute(
      `INSERT INTO users (user_id, full_name, email, password_hash, role_id, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, name, email, hash, roleId, status, now, now],
    );
  }

  // 2. Create Businesses
  const tajId = 'biz-taj-restaurant-001';
  const horizonId = 'biz-horizon-dental-002';
  const auraId = 'biz-aura-wellness-003';

  const businesses = [
    {
      id: tajId,
      name: 'Taj Restaurant',
      slug: 'taj-restaurant',
      logo: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=240&h=240&fit=crop',
      desc: 'Authentic Indian fine dining featuring seasonal regional spices, hand-crafted tandoor specialties, and warm hospitality.',
      category: 'Restaurant & Dining',
      address: '42 Marine Drive, Colaba, Mumbai 400001',
      phone: '+91 22 4901 8822',
      email: 'hospitality@tajrestaurant.com',
      website: 'https://tajrestaurant.example.com',
      googleUrl: 'https://search.google.com/local/writereview?placeid=ChIJT-diiHkrODoRL9WRnRUDhzU',
      welcome:
        'Thank you for visiting Taj Restaurant! We would love to hear about your experience. Share a few details about your visit, and our AI assistant will help you express your feedback.',
      heading: 'What did you like about our service?',
      allowPromptEdit: true,
      status: 'ACTIVE',
      prompt:
        "You are an AI review-writing assistant for Taj Restaurant. Generate natural, conversational review suggestions based on the business information and the customer's actual experience. Use simple language and avoid exaggerated marketing statements. Generate three different review options with different writing styles. Do not invent customer experiences, services, products, or facts.",
    },
    {
      id: horizonId,
      name: 'Horizon Dental Studio',
      slug: 'horizon-dental',
      logo: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=240&h=240&fit=crop',
      desc: 'Modern family and cosmetic dentistry focused on gentle care, transparent treatment plans, and comfortable visits.',
      category: 'Healthcare & Dental',
      address: '118 Indiranagar 100 Feet Road, Bengaluru 560038',
      phone: '+91 80 4120 9933',
      email: 'care@horizondental.com',
      website: 'https://horizondental.example.com',
      googleUrl: 'https://g.page/r/horizon-dental-studio/review',
      welcome:
        'Thank you for visiting Horizon Dental Studio! Tell us briefly how your appointment went, and our AI assistant will draft three authentic review options for you.',
      heading: 'How was your visit with our dental care team?',
      allowPromptEdit: true,
      status: 'ACTIVE',
      prompt:
        "You are an AI review-writing assistant for Horizon Dental Studio. Create warm, trustworthy, plain-spoken Google review options grounded solely in the patient's stated experience. Never claim specific medical outcomes or procedures the patient did not mention.",
    },
    {
      id: auraId,
      name: 'Aura Wellness & Spa',
      slug: 'aura-wellness',
      logo: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=240&h=240&fit=crop',
      desc: 'Boutique holistic spa offering therapeutic massages, aromatherapy, and restorative wellness rituals.',
      category: 'Wellness & Spa',
      address: '75 Koregaon Park Lane 6, Pune 411001',
      phone: '+91 20 6789 4411',
      email: 'hello@aurawellness.com',
      website: 'https://aurawellness.example.com',
      googleUrl: 'https://g.page/r/aura-wellness-spa/review',
      welcome:
        'Thank you for unwinding at Aura Wellness & Spa! Share a few thoughts from your session and choose a review style that feels right to you.',
      heading: 'What stood out during your wellness session?',
      allowPromptEdit: false,
      status: 'ACTIVE',
      prompt:
        'You are an AI review-writing assistant for Aura Wellness & Spa. Write calm, sincere, conversational review suggestions reflecting only what the guest actually shared.',
    },
  ];

  for (const b of businesses) {
    await db.execute(
      `INSERT INTO businesses (
        business_id, business_name, business_slug, logo_url, description, category,
        address, contact_number, email, website_url, google_review_url,
        welcome_message, feedback_heading, allow_business_prompt_edit, status, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        b.id,
        b.name,
        b.slug,
        b.logo,
        b.desc,
        b.category,
        b.address,
        b.phone,
        b.email,
        b.website,
        b.googleUrl,
        b.welcome,
        b.heading,
        b.allowPromptEdit,
        b.status,
        daysAgoIso(25),
        now,
      ],
    );

    await db.execute(
      `INSERT INTO ai_configurations (
        configuration_id, business_id, provider, api_id, api_endpoint, encrypted_api_key, api_key_hint,
        model_name, system_prompt, business_prompt, temperature, max_tokens, language, is_active, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        crypto.randomUUID(),
        b.id,
        'local_ai',
        `api-${b.slug}`,
        '',
        null,
        null,
        'reviewpulse-smart-v1',
        DEFAULT_SYSTEM_PROMPT,
        b.prompt,
        0.7,
        600,
        'English',
        true,
        now,
      ],
    );
  }

  // 3. Assign Users to Businesses
  const assignments = [
    [tajId, tajAdminId],
    [tajId, tajStaffId],
    [horizonId, horizonAdminId],
  ];

  for (const [bId, uId] of assignments) {
    await db.execute(
      `INSERT INTO business_users (id, business_id, user_id, assigned_at) VALUES ($1, $2, $3, $4)`,
      [crypto.randomUUID(), bId, uId, now],
    );
  }

  // 4. Create QR & NFC Devices
  const devices = [
    {
      id: 'dev-taj-qr-1',
      businessId: tajId,
      type: 'QR',
      label: 'Table Tent QR — Main Dining',
      code: 'QR-TAJ-01',
      slug: 'taj-restaurant',
      scans: 48,
    },
    {
      id: 'dev-taj-nfc-1',
      businessId: tajId,
      type: 'NFC',
      label: 'Reception Counter NFC Stand',
      code: 'NFC-TAJ-01',
      slug: 'taj-restaurant',
      scans: 34,
    },
    {
      id: 'dev-horizon-qr-1',
      businessId: horizonId,
      type: 'QR',
      label: 'Check-Out Desk QR Card',
      code: 'QR-HOR-01',
      slug: 'horizon-dental',
      scans: 29,
    },
    {
      id: 'dev-horizon-nfc-1',
      businessId: horizonId,
      type: 'NFC',
      label: 'Waiting Lounge NFC Tap',
      code: 'NFC-HOR-01',
      slug: 'horizon-dental',
      scans: 19,
    },
    {
      id: 'dev-aura-qr-1',
      businessId: auraId,
      type: 'QR',
      label: 'Spa Lounge QR Plaque',
      code: 'QR-AUR-01',
      slug: 'aura-wellness',
      scans: 22,
    },
  ];

  for (const dev of devices) {
    const redirectUrl = `${baseUrl}/${dev.slug}?source=${dev.type.toLowerCase()}&device=${dev.code}`;
    await db.execute(
      `INSERT INTO qr_nfc_devices (
        device_id, business_id, device_type, device_label, device_code, redirect_url, status, scan_count, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [dev.id, dev.businessId, dev.type, dev.label, dev.code, redirectUrl, 'ACTIVE', dev.scans, daysAgoIso(20), now],
    );
  }

  // 5. Seed Realistic Multi-Day Analytics & Sample Review Generations
  const sampleEvents: Array<{ biz: string; dev: string | null; type: string; daysAgo: number }> = [];
  for (let d = 0; d < 18; d++) {
    const visits = 2 + (d % 4);
    for (let i = 0; i < visits; i++) {
      const biz = i % 3 === 0 ? tajId : i % 3 === 1 ? horizonId : auraId;
      const isNfc = (d + i) % 3 === 0;
      const dev =
        biz === tajId
          ? isNfc
            ? 'dev-taj-nfc-1'
            : 'dev-taj-qr-1'
          : biz === horizonId
            ? isNfc
              ? 'dev-horizon-nfc-1'
              : 'dev-horizon-qr-1'
            : 'dev-aura-qr-1';

      sampleEvents.push({ biz, dev, type: isNfc ? 'NFC_SCAN' : 'QR_SCAN', daysAgo: d });
      sampleEvents.push({ biz, dev, type: 'PAGE_VISIT', daysAgo: d });
      if ((d + i) % 2 === 0) {
        sampleEvents.push({ biz, dev, type: 'AI_GENERATION', daysAgo: d });
        sampleEvents.push({ biz, dev, type: 'REVIEW_COPIED', daysAgo: d });
      }
    }
  }

  for (const ev of sampleEvents) {
    await db.execute(
      `INSERT INTO engagement_analytics (analytics_id, business_id, device_id, event_type, session_id, metadata, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        crypto.randomUUID(),
        ev.biz,
        ev.dev,
        ev.type,
        `seed-sess-${ev.daysAgo}-${ev.biz.slice(0, 6)}`,
        null,
        daysAgoIso(ev.daysAgo, 10 + (ev.daysAgo % 9)),
      ],
    );
  }

  const sampleGenerations = [
    {
      biz: tajId,
      exp: 'The butter chicken and garlic naan were delicious, staff was friendly, and service was quick.',
      o1: 'The butter chicken and garlic naan were delicious, and the staff at Taj Restaurant was very friendly. Service was quick, and I really enjoyed the meal.',
      o2: 'Had a wonderful dining experience at Taj Restaurant. The butter chicken and garlic naan stood out for their flavor, the team was welcoming, and our food arrived promptly.',
      o3: 'Delicious butter chicken and garlic naan, friendly staff, and quick service at Taj Restaurant. Great experience overall!',
      sel: 2,
      days: 1,
    },
    {
      biz: tajId,
      exp: 'Great ambiance for family dinner and attentive waiters.',
      o1: 'Taj Restaurant had a great ambiance for our family dinner, and the waiters were very attentive throughout the evening.',
      o2: 'We visited Taj Restaurant for a family dinner and really appreciated the comfortable ambiance along with attentive service from the waitstaff.',
      o3: 'Great ambiance for a family dinner and attentive waiters at Taj Restaurant.',
      sel: 1,
      days: 3,
    },
    {
      biz: horizonId,
      exp: 'Painless teeth cleaning, Dr. Mehta explained everything clearly and the clinic was spotless.',
      o1: 'Had a painless teeth cleaning at Horizon Dental Studio. Dr. Mehta explained everything clearly, and the clinic was spotless.',
      o2: 'My visit to Horizon Dental Studio was very comfortable. The teeth cleaning was painless, the clinic felt spotless, and Dr. Mehta took time to explain every step clearly.',
      o3: 'Spotless clinic, painless teeth cleaning, and clear communication from Dr. Mehta at Horizon Dental Studio.',
      sel: 3,
      days: 2,
    },
  ];

  for (const g of sampleGenerations) {
    await db.execute(
      `INSERT INTO review_generations (
        generation_id, business_id, customer_experience, generated_option_1, generated_option_2, generated_option_3,
        selected_option, language, provider_used, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [crypto.randomUUID(), g.biz, g.exp, g.o1, g.o2, g.o3, g.sel, 'English', 'local_ai', daysAgoIso(g.days, 15)],
    );
  }

  // Seed sample copied comment history (retired comments that will never be shown again)
  const sampleCopiedHistory = [
    {
      biz: tajId,
      style: 'Natural & Simple',
      text: 'Loved the authentic Indian fine dining at Taj Restaurant. The seasonal spices and tandoor specialties were memorable.',
      dev: 'QR-TAJ-01',
      days: 1,
    },
    {
      biz: horizonId,
      style: 'Short & Professional',
      text: 'Gentle care and transparent treatment plan at Horizon Dental Studio. Very comfortable visit.',
      dev: 'NFC-HOR-01',
      days: 2,
    },
  ];

  for (const item of sampleCopiedHistory) {
    const cId = crypto.randomUUID();
    const ts = daysAgoIso(item.days, 14);
    await db.execute(
      `INSERT INTO ai_comments (
        comment_id, business_id, style_label, comment_text, language, provider_used, status, created_at, copied_at
      ) VALUES ($1,$2,$3,$4,'English','local_ai','COPIED',$5,$5)`,
      [cId, item.biz, item.style, item.text, ts],
    );
    await db.execute(
      `INSERT INTO copied_comment_history (
        history_id, business_id, comment_id, style_label, original_comment, copied_comment,
        language, provider_used, session_id, device_code, copied_at
      ) VALUES ($1,$2,$3,$4,$5,$6,'English','local_ai','seed-session',$7,$8)`,
      [crypto.randomUUID(), item.biz, cId, item.style, item.text, item.text, item.dev, ts],
    );
  }

  await db.execute(
    `INSERT INTO audit_logs (log_id, user_id, business_id, action, details, created_at)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [crypto.randomUUID(), superAdminId, null, 'SYSTEM_SEEDED', 'Initial multi-tenant demo data created', now],
  );
}

// Allow running directly via `npm run seed`
if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  import('dotenv/config')
    .then(() => initDatabase())
    .then(() => seedIfEmpty())
    .then(() => {
      console.log('Database seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
