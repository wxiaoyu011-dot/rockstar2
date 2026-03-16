import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import Database from 'better-sqlite3';

const db = new Database('banana_climbing.db');

// Initialize DB schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    avatar_url TEXT,
    location TEXT,
    flash_v INTEGER DEFAULT 0,
    stable_v INTEGER DEFAULT 0,
    max_v INTEGER DEFAULT 0
  );
`);

// Add missing columns if they don't exist
const tableInfo = db.pragma('table_info(users)') as any[];
if (!tableInfo.find(c => c.name === 'flash_v')) {
  db.exec(`
    ALTER TABLE users ADD COLUMN flash_v INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN stable_v INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN max_v INTEGER DEFAULT 0;
  `);
}
if (!tableInfo.find(c => c.name === 'height')) {
  db.exec(`
    ALTER TABLE users ADD COLUMN height INTEGER DEFAULT 170;
    ALTER TABLE users ADD COLUMN wingspan INTEGER DEFAULT 170;
  `);
}

db.exec(`
  CREATE TABLE IF NOT EXISTS gyms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    city TEXT,
    name TEXT,
    address TEXT,
    phone TEXT,
    hours TEXT,
    images TEXT
  );

  CREATE TABLE IF NOT EXISTS gym_activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER,
    title TEXT,
    description TEXT,
    image_url TEXT,
    FOREIGN KEY(gym_id) REFERENCES gyms(id)
  );

  CREATE TABLE IF NOT EXISTS routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER,
    grade INTEGER,
    routesetter TEXT,
    description TEXT,
    image_url TEXT,
    holds_markers TEXT,
    holds TEXT,
    movements TEXT,
    styles TEXT,
    angles TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(gym_id) REFERENCES gyms(id)
  );

  CREATE TABLE IF NOT EXISTS route_opinions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id INTEGER,
    user_id INTEGER,
    suggested_grade INTEGER,
    flash BOOLEAN,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(route_id) REFERENCES routes(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    image_url TEXT,
    caption TEXT,
    likes INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS post_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER,
    user_id INTEGER,
    text TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(post_id) REFERENCES posts(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS post_likes (
    user_id INTEGER,
    post_id INTEGER,
    PRIMARY KEY(user_id, post_id),
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(post_id) REFERENCES posts(id)
  );

  CREATE TABLE IF NOT EXISTS beta_routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    route_id INTEGER,
    gym TEXT,
    grade INTEGER,
    flash BOOLEAN,
    image_url TEXT,
    video_url TEXT,
    route_markers TEXT,
    likes INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(route_id) REFERENCES routes(id)
  );

  CREATE TABLE IF NOT EXISTS beta_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    beta_id INTEGER,
    user_id INTEGER,
    text TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(beta_id) REFERENCES beta_routes(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS beta_likes (
    user_id INTEGER,
    beta_id INTEGER,
    PRIMARY KEY(user_id, beta_id),
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(beta_id) REFERENCES beta_routes(id)
  );

  CREATE TABLE IF NOT EXISTS sent (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    grade INTEGER NOT NULL,
    gym TEXT NOT NULL,
    movement TEXT,
    routesetter TEXT,
    flash BOOLEAN,
    notes TEXT,
    holds TEXT,
    movements TEXT,
    styles TEXT,
    angles TEXT,
    image_url TEXT,
    video_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS sent_progress (
    grade INTEGER PRIMARY KEY,
    required_count INTEGER NOT NULL
  );
`);

const routeTableInfo = db.pragma('table_info(routes)') as any[];
if (routeTableInfo.length > 0) {
  if (!routeTableInfo.find(c => c.name === 'holds')) db.exec(`ALTER TABLE routes ADD COLUMN holds TEXT;`);
  if (!routeTableInfo.find(c => c.name === 'movements')) db.exec(`ALTER TABLE routes ADD COLUMN movements TEXT;`);
  if (!routeTableInfo.find(c => c.name === 'styles')) db.exec(`ALTER TABLE routes ADD COLUMN styles TEXT;`);
  if (!routeTableInfo.find(c => c.name === 'angles')) db.exec(`ALTER TABLE routes ADD COLUMN angles TEXT;`);
}

const sentTableInfo = db.pragma('table_info(sent)') as any[];
if (sentTableInfo.length > 0) {
  if (!sentTableInfo.find(c => c.name === 'movements')) db.exec(`ALTER TABLE sent ADD COLUMN movements TEXT;`);
  if (!sentTableInfo.find(c => c.name === 'styles')) db.exec(`ALTER TABLE sent ADD COLUMN styles TEXT;`);
  if (!sentTableInfo.find(c => c.name === 'angles')) db.exec(`ALTER TABLE sent ADD COLUMN angles TEXT;`);
}

const betaTableInfo = db.pragma('table_info(beta_routes)') as any[];
if (betaTableInfo.length > 0) {
  if (!betaTableInfo.find(c => c.name === 'route_markers')) {
    db.exec(`ALTER TABLE beta_routes ADD COLUMN route_markers TEXT;`);
  }
  if (!betaTableInfo.find(c => c.name === 'route_id')) {
    db.exec(`ALTER TABLE beta_routes ADD COLUMN route_id INTEGER;`);
  }
}

// Seed data if empty
const progressCount = db.prepare('SELECT COUNT(*) as count FROM sent_progress').get() as { count: number };
if (progressCount.count === 0) {
  const insertProgress = db.prepare('INSERT INTO sent_progress (grade, required_count) VALUES (?, ?)');
  const targets = [3, 16, 16, 18, 18, 23, 25, 25, 26, 27, 27, 28, 29, 30, 30, 30, 30, 30];
  const insertMany = db.transaction((targets: number[]) => {
    for (let i = 0; i < targets.length; i++) {
      insertProgress.run(i, targets[i]);
    }
  });
  insertMany(targets);
}

const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
if (userCount.count === 0) {
  db.prepare('INSERT INTO users (username, avatar_url, location, flash_v, stable_v, max_v) VALUES (?, ?, ?, ?, ?, ?)').run(
    'Banana Climber',
    'https://picsum.photos/seed/climber/150/150',
    'Earth',
    5, 6, 8
  );
}

const postCount = db.prepare('SELECT COUNT(*) as count FROM posts').get() as { count: number };
if (postCount.count === 0) {
  const insertPost = db.prepare('INSERT INTO posts (user_id, image_url, caption) VALUES (1, ?, ?)');
  insertPost.run('https://picsum.photos/seed/climb1/300/300', 'First climb!');
  insertPost.run('https://picsum.photos/seed/climb2/300/300', 'Tough one today.');
  insertPost.run('https://picsum.photos/seed/climb3/300/300', 'Sending V5!');
}

const betaCount = db.prepare('SELECT COUNT(*) as count FROM beta_routes').get() as { count: number };
if (betaCount.count === 0) {
  const insertBeta = db.prepare('INSERT INTO beta_routes (user_id, gym, grade, flash, image_url) VALUES (1, ?, ?, ?, ?)');
  insertBeta.run('BananaGym', 5, 1, 'https://picsum.photos/seed/wall1/600/300');
  insertBeta.run('PeakGym', 7, 0, 'https://picsum.photos/seed/wall2/600/300');
  insertBeta.run('BananaGym', 4, 1, 'https://picsum.photos/seed/wall3/600/300');
}

const gymCount = db.prepare('SELECT COUNT(*) as count FROM gyms').get() as { count: number };
if (gymCount.count === 0) {
  const insertGym = db.prepare('INSERT INTO gyms (city, name, address, phone, hours, images) VALUES (?, ?, ?, ?, ?, ?)');
  const insertActivity = db.prepare('INSERT INTO gym_activities (gym_id, title, description) VALUES (?, ?, ?)');
  const insertRoute = db.prepare('INSERT INTO routes (gym_id, grade, routesetter, description, image_url, holds_markers) VALUES (?, ?, ?, ?, ?, ?)');

  const defaultHours = '09:00 - 22:30';
  const defaultPhone = '400-888-8888';
  const defaultImages = JSON.stringify(['https://picsum.photos/seed/gym1/800/400', 'https://picsum.photos/seed/gym2/800/400']);

  // Shenzhen Gyms
  const sz1 = insertGym.run('深圳', '后海汇', '南山区后海汇B1层', defaultPhone, defaultHours, defaultImages);
  const sz2 = insertGym.run('深圳', '嘉乐道', '福田区嘉乐道攀岩馆', defaultPhone, defaultHours, defaultImages);
  const sz3 = insertGym.run('深圳', 'In城市', '罗湖区In城市购物中心', defaultPhone, defaultHours, defaultImages);

  // Other Cities
  const cities = ['上海', '武汉', '成都', '北京', '重庆'];
  cities.forEach(city => {
    insertGym.run(city, `${city}香蕉攀岩`, `${city}市中心区`, defaultPhone, defaultHours, defaultImages);
  });

  // Seed activities for sz1
  insertActivity.run(sz1.lastInsertRowid, '三八妇女节活动', '女生免费体验攀岩！');
  insertActivity.run(sz1.lastInsertRowid, '换线通知', '本周四晚V3-V5区域换线，请大家注意安全。');
  insertActivity.run(sz1.lastInsertRowid, '新手公开课', '周六下午2点，专业教练带你入门。');

  // Seed routes for sz1
  const markers = JSON.stringify([
    { id: '1', x: 20, y: 80, type: 'start' },
    { id: '2', x: 40, y: 60, type: 'zone' },
    { id: '3', x: 60, y: 40, type: 'zone' },
    { id: '4', x: 80, y: 20, type: 'end' }
  ]);
  insertRoute.run(sz1.lastInsertRowid, 3, 'Banana Setter', 'Dynamic start to a crimpy finish.', 'https://picsum.photos/seed/route1/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 5, 'Monkey King', 'Power endurance test piece.', 'https://picsum.photos/seed/route2/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 4, 'Banana Setter', 'Technical slab with tiny feet.', 'https://picsum.photos/seed/route3/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 6, 'Pro Setter', 'Extreme overhang with big moves.', 'https://picsum.photos/seed/route4/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 2, 'Junior Setter', 'Fun ladder for beginners.', 'https://picsum.photos/seed/route5/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 7, 'Master Setter', 'The ultimate challenge.', 'https://picsum.photos/seed/route6/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 4, 'Sam', 'Coordination dyno', 'https://picsum.photos/seed/route7/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 8, 'Chris', 'The Big Roof', 'https://picsum.photos/seed/route8/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 3, 'Alex', 'Slabby goodness', 'https://picsum.photos/seed/route9/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 5, 'Sam', 'Electric movement', 'https://picsum.photos/seed/route10/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 1, 'Junior Setter', 'Very easy warm up', 'https://picsum.photos/seed/route11/600/800', markers);
  insertRoute.run(sz1.lastInsertRowid, 9, 'Pro Setter', 'Insane project', 'https://picsum.photos/seed/route12/600/800', markers);
}

  async function startServer() {
    const app = express();
    const PORT = 3000;
  
    app.use(express.json({ limit: '50mb' }));
    app.use(express.urlencoded({ limit: '50mb', extended: true }));
  
    // API Routes
    app.get('/api/user', (req, res) => {
    const user = db.prepare('SELECT * FROM users LIMIT 1').get();
    res.json(user);
  });

  app.put('/api/user', (req, res) => {
    const { username, location, flash_v, stable_v, max_v, avatar_url, height, wingspan } = req.body;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    db.prepare(`
      UPDATE users 
      SET username = ?, location = ?, flash_v = ?, stable_v = ?, max_v = ?, avatar_url = ?, height = ?, wingspan = ?
      WHERE id = ?
    `).run(username, location, flash_v, stable_v, max_v, avatar_url, height, wingspan, user.id);
    res.json({ success: true });
  });

  // Gyms API
  app.get('/api/gyms', (req, res) => {
    const city = req.query.city as string;
    let gyms;
    if (city) {
      gyms = db.prepare('SELECT * FROM gyms WHERE city = ?').all(city);
    } else {
      gyms = db.prepare('SELECT * FROM gyms').all();
    }
    res.json(gyms.map((g: any) => ({ ...g, images: JSON.parse(g.images || '[]') })));
  });

  app.get('/api/gyms/:id', (req, res) => {
    const gym = db.prepare('SELECT * FROM gyms WHERE id = ?').get(req.params.id) as any;
    if (!gym) return res.status(404).json({ error: 'Not found' });
    res.json({ ...gym, images: JSON.parse(gym.images || '[]') });
  });

  app.put('/api/gyms/:id', (req, res) => {
    const { name, address, phone, hours, images } = req.body;
    db.prepare(`
      UPDATE gyms 
      SET name = ?, address = ?, phone = ?, hours = ?, images = ?
      WHERE id = ?
    `).run(name, address, phone, hours, JSON.stringify(images || []), req.params.id);
    const updatedGym = db.prepare('SELECT * FROM gyms WHERE id = ?').get(req.params.id) as any;
    res.json({ ...updatedGym, images: JSON.parse(updatedGym.images || '[]') });
  });

  app.get('/api/gyms/:id/activities', (req, res) => {
    const activities = db.prepare('SELECT * FROM gym_activities WHERE gym_id = ?').all(req.params.id);
    res.json(activities);
  });

  app.post('/api/gyms/:id/activities', (req, res) => {
    const { title, description } = req.body;
    const info = db.prepare('INSERT INTO gym_activities (gym_id, title, description) VALUES (?, ?, ?)').run(req.params.id, title, description);
    const newActivity = db.prepare('SELECT * FROM gym_activities WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(newActivity);
  });

  app.put('/api/activities/:id', (req, res) => {
    const { title, description } = req.body;
    db.prepare('UPDATE gym_activities SET title = ?, description = ? WHERE id = ?').run(title, description, req.params.id);
    const updated = db.prepare('SELECT * FROM gym_activities WHERE id = ?').get(req.params.id);
    res.json(updated);
  });

  app.delete('/api/activities/:id', (req, res) => {
    db.prepare('DELETE FROM gym_activities WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  app.get('/api/gyms/:id/routes', (req, res) => {
    const routes = db.prepare('SELECT * FROM routes WHERE gym_id = ? ORDER BY created_at DESC').all(req.params.id);
    res.json(routes.map((r: any) => ({ 
      ...r, 
      holds_markers: JSON.parse(r.holds_markers || '[]'),
      holds: JSON.parse(r.holds || '[]'),
      movements: JSON.parse(r.movements || '[]'),
      styles: JSON.parse(r.styles || '[]'),
      angles: JSON.parse(r.angles || '[]')
    })));
  });

  app.post('/api/routes', (req, res) => {
    const { gym_id, grade, routesetter, description, image_url, holds_markers, holds, movements, styles, angles } = req.body;
    const info = db.prepare('INSERT INTO routes (gym_id, grade, routesetter, description, image_url, holds_markers, holds, movements, styles, angles) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      gym_id, grade, routesetter, description, image_url, 
      JSON.stringify(holds_markers || []),
      JSON.stringify(holds || []),
      JSON.stringify(movements || []),
      JSON.stringify(styles || []),
      JSON.stringify(angles || [])
    );
    const newRoute = db.prepare('SELECT * FROM routes WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ 
      ...newRoute, 
      holds_markers: JSON.parse((newRoute as any).holds_markers || '[]'),
      holds: JSON.parse((newRoute as any).holds || '[]'),
      movements: JSON.parse((newRoute as any).movements || '[]'),
      styles: JSON.parse((newRoute as any).styles || '[]'),
      angles: JSON.parse((newRoute as any).angles || '[]')
    });
  });

  app.get('/api/routes/:id', (req, res) => {
    const route = db.prepare('SELECT * FROM routes WHERE id = ?').get(req.params.id) as any;
    if (!route) return res.status(404).json({ error: 'Not found' });
    res.json({ 
      ...route, 
      holds_markers: JSON.parse(route.holds_markers || '[]'),
      holds: JSON.parse(route.holds || '[]'),
      movements: JSON.parse(route.movements || '[]'),
      styles: JSON.parse(route.styles || '[]'),
      angles: JSON.parse(route.angles || '[]')
    });
  });

  app.delete('/api/routes/:id', (req, res) => {
    const routeId = req.params.id;
    console.log(`Attempting to delete route ${routeId}`);
    try {
      // Cascade delete beta comments and likes
      const betas = db.prepare('SELECT id FROM beta_routes WHERE route_id = ?').all(routeId) as { id: number }[];
      console.log(`Found ${betas.length} betas for route ${routeId}`);
      
      db.transaction(() => {
        for (const beta of betas) {
          db.prepare('DELETE FROM beta_comments WHERE beta_id = ?').run(beta.id);
          db.prepare('DELETE FROM beta_likes WHERE beta_id = ?').run(beta.id);
        }
        
        const opinions = db.prepare('DELETE FROM route_opinions WHERE route_id = ?').run(routeId);
        console.log(`Deleted ${opinions.changes} opinions`);
        
        const deletedBetas = db.prepare('DELETE FROM beta_routes WHERE route_id = ?').run(routeId);
        console.log(`Deleted ${deletedBetas.changes} betas`);
        
        const result = db.prepare('DELETE FROM routes WHERE id = ?').run(routeId);
        console.log(`Deleted route ${routeId}, changes: ${result.changes}`);
      })();
      
      res.json({ success: true });
    } catch (error: any) {
      console.error(`Error deleting route ${routeId}:`, error);
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/routes/:id/opinions', (req, res) => {
    const { suggested_grade, flash } = req.body;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    const info = db.prepare('INSERT INTO route_opinions (route_id, user_id, suggested_grade, flash) VALUES (?, ?, ?, ?)').run(req.params.id, user.id, suggested_grade, flash ? 1 : 0);
    res.status(201).json({ success: true });
  });

  app.get('/api/routes/:id/stats', (req, res) => {
    const routeId = req.params.id;
    
    // Get unique users who have either submitted an opinion or uploaded a beta
    const uniqueUsers = db.prepare(`
      SELECT DISTINCT u.id, u.height, u.wingspan, 
             COALESCE(o.suggested_grade, r.grade) as suggested_grade,
             MAX(COALESCE(o.flash, 0), COALESCE(b.flash, 0)) as flash
      FROM users u
      LEFT JOIN route_opinions o ON u.id = o.user_id AND o.route_id = ?
      LEFT JOIN beta_routes b ON u.id = b.user_id AND b.route_id = ?
      JOIN routes r ON r.id = ?
      WHERE o.id IS NOT NULL OR b.id IS NOT NULL
      GROUP BY u.id
    `).all(routeId, routeId, routeId) as any[];

    const total = uniqueUsers.length;
    const flashes = uniqueUsers.filter(u => u.flash).length;
    
    const gradeDistribution: Record<number, number> = {};
    const heightDistribution: Record<number, number> = {};
    const wingspanDistribution: Record<number, number> = {};

    uniqueUsers.forEach(u => {
      gradeDistribution[u.suggested_grade] = (gradeDistribution[u.suggested_grade] || 0) + 1;
      if (u.height) heightDistribution[u.height] = (heightDistribution[u.height] || 0) + 1;
      if (u.wingspan) wingspanDistribution[u.wingspan] = (wingspanDistribution[u.wingspan] || 0) + 1;
    });

    res.json({ total, flashes, gradeDistribution, heightDistribution, wingspanDistribution });
  });

  app.get('/api/routes/:id/betas', (req, res) => {
    const betas = db.prepare(`
      SELECT b.*, u.username, u.avatar_url,
      (SELECT COUNT(*) FROM beta_comments WHERE beta_id = b.id) as comments_count
      FROM beta_routes b
      JOIN users u ON b.user_id = u.id
      WHERE b.route_id = ?
      ORDER BY b.created_at DESC
    `).all(req.params.id);
    
    const betasWithComments = betas.map((b: any) => {
      const comments = db.prepare(`
        SELECT c.*, u.username, u.avatar_url 
        FROM beta_comments c 
        JOIN users u ON c.user_id = u.id 
        WHERE c.beta_id = ? 
        ORDER BY c.created_at ASC
      `).all(b.id);
      return { ...b, flash: Boolean(b.flash), comments };
    });
    
    res.json(betasWithComments);
  });

  // Posts API
  app.get('/api/posts', (req, res) => {
    const posts = db.prepare(`
      SELECT p.*, u.username, u.avatar_url,
      (SELECT COUNT(*) FROM post_comments WHERE post_id = p.id) as comments_count
      FROM posts p
      JOIN users u ON p.user_id = u.id
      ORDER BY p.created_at DESC
    `).all();
    
    const postsWithComments = posts.map((p: any) => {
      const comments = db.prepare('SELECT c.*, u.username FROM post_comments c JOIN users u ON c.user_id = u.id WHERE post_id = ? ORDER BY c.created_at ASC').all(p.id);
      return { ...p, comments };
    });
    
    res.json(postsWithComments);
  });

  app.post('/api/posts', (req, res) => {
    const { image_url, caption } = req.body;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    const info = db.prepare('INSERT INTO posts (user_id, image_url, caption) VALUES (?, ?, ?)').run(user.id, image_url, caption);
    const newPost = db.prepare('SELECT * FROM posts WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(newPost);
  });

  app.post('/api/posts/:id/like', (req, res) => {
    const postId = req.params.id;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    
    const existing = db.prepare('SELECT * FROM post_likes WHERE user_id = ? AND post_id = ?').get(user.id, postId);
    let liked = false;
    
    if (existing) {
      db.prepare('DELETE FROM post_likes WHERE user_id = ? AND post_id = ?').run(user.id, postId);
      db.prepare('UPDATE posts SET likes = likes - 1 WHERE id = ?').run(postId);
    } else {
      db.prepare('INSERT INTO post_likes (user_id, post_id) VALUES (?, ?)').run(user.id, postId);
      db.prepare('UPDATE posts SET likes = likes + 1 WHERE id = ?').run(postId);
      liked = true;
    }
    
    const post = db.prepare('SELECT likes FROM posts WHERE id = ?').get(postId) as { likes: number };
    res.json({ likes: post.likes, liked });
  });

  app.post('/api/posts/:id/comment', (req, res) => {
    const postId = req.params.id;
    const { text } = req.body;
    const user = db.prepare('SELECT id, username FROM users LIMIT 1').get() as { id: number, username: string };
    
    const info = db.prepare('INSERT INTO post_comments (post_id, user_id, text) VALUES (?, ?, ?)').run(postId, user.id, text);
    res.status(201).json({ id: info.lastInsertRowid, user_id: user.id, username: user.username, text, created_at: new Date().toISOString() });
  });

  app.delete('/api/posts/:id', (req, res) => {
    const postId = req.params.id;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    
    // Verify ownership
    const post = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(postId) as { user_id: number };
    if (!post || post.user_id !== user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    // Delete related records first
    db.prepare('DELETE FROM post_comments WHERE post_id = ?').run(postId);
    db.prepare('DELETE FROM post_likes WHERE post_id = ?').run(postId);
    
    // Delete post
    db.prepare('DELETE FROM posts WHERE id = ?').run(postId);
    
    res.json({ success: true });
  });

  // Beta API
  app.get('/api/beta', (req, res) => {
    const routes = db.prepare(`
      SELECT b.*, u.username, u.avatar_url,
      (SELECT COUNT(*) FROM beta_comments WHERE beta_id = b.id) as comments_count
      FROM beta_routes b
      JOIN users u ON b.user_id = u.id
      ORDER BY b.created_at DESC
    `).all();
    
    const routesWithComments = routes.map((r: any) => {
      const comments = db.prepare('SELECT c.*, u.username, u.avatar_url FROM beta_comments c JOIN users u ON c.user_id = u.id WHERE beta_id = ? ORDER BY c.created_at ASC').all(r.id);
      return { ...r, flash: Boolean(r.flash), comments, route_markers: r.route_markers ? JSON.parse(r.route_markers) : [] };
    });
    
    res.json(routesWithComments);
  });

  app.post('/api/beta', (req, res) => {
    const { gym, grade, flash, image_url, video_url, route_markers, route_id } = req.body;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    const info = db.prepare('INSERT INTO beta_routes (user_id, gym, grade, flash, image_url, video_url, route_markers, route_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(user.id, gym, grade, flash ? 1 : 0, image_url, video_url, JSON.stringify(route_markers || []), route_id || null);
    const newRoute = db.prepare('SELECT * FROM beta_routes WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ ...newRoute, flash: Boolean((newRoute as any).flash), route_markers: JSON.parse((newRoute as any).route_markers || '[]') });
  });

  app.post('/api/beta/:id/like', (req, res) => {
    const betaId = req.params.id;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    
    const existing = db.prepare('SELECT * FROM beta_likes WHERE user_id = ? AND beta_id = ?').get(user.id, betaId);
    let liked = false;
    
    if (existing) {
      db.prepare('DELETE FROM beta_likes WHERE user_id = ? AND beta_id = ?').run(user.id, betaId);
      db.prepare('UPDATE beta_routes SET likes = likes - 1 WHERE id = ?').run(betaId);
    } else {
      db.prepare('INSERT INTO beta_likes (user_id, beta_id) VALUES (?, ?)').run(user.id, betaId);
      db.prepare('UPDATE beta_routes SET likes = likes + 1 WHERE id = ?').run(betaId);
      liked = true;
    }
    
    const route = db.prepare('SELECT likes FROM beta_routes WHERE id = ?').get(betaId) as { likes: number };
    res.json({ likes: route.likes, liked });
  });

  app.post('/api/beta/:id/comment', (req, res) => {
    const betaId = req.params.id;
    const { text } = req.body;
    const user = db.prepare('SELECT id, username, avatar_url FROM users LIMIT 1').get() as { id: number, username: string, avatar_url: string };
    
    const info = db.prepare('INSERT INTO beta_comments (beta_id, user_id, text) VALUES (?, ?, ?)').run(betaId, user.id, text);
    res.status(201).json({ id: info.lastInsertRowid, user_id: user.id, username: user.username, avatar_url: user.avatar_url, text, created_at: new Date().toISOString() });
  });

  app.delete('/api/beta/:id', (req, res) => {
    const betaId = req.params.id;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    
    // Verify ownership
    const route = db.prepare('SELECT user_id FROM beta_routes WHERE id = ?').get(betaId) as { user_id: number };
    if (!route || route.user_id !== user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    // Delete related records first
    db.prepare('DELETE FROM beta_comments WHERE beta_id = ?').run(betaId);
    db.prepare('DELETE FROM beta_likes WHERE beta_id = ?').run(betaId);
    
    // Delete route
    db.prepare('DELETE FROM beta_routes WHERE id = ?').run(betaId);
    
    res.json({ success: true });
  });

  app.get('/api/sent/progress', (req, res) => {
    const progressDefs = db.prepare('SELECT grade, required_count FROM sent_progress').all() as any[];
    const sent = db.prepare('SELECT grade, notes FROM sent').all() as any[];
    const betas = db.prepare('SELECT grade, route_id FROM beta_routes').all() as any[];
    
    const gradeCounts: Record<number, number> = {};
    const routeIdsSeen = new Set<number>();
    
    sent.forEach(s => {
      let routeId = null;
      if (s.notes && s.notes.startsWith('Sent route ')) {
        routeId = parseInt(s.notes.replace('Sent route ', ''));
      }
      if (routeId) routeIdsSeen.add(routeId);
      
      gradeCounts[s.grade] = (gradeCounts[s.grade] || 0) + 1;
    });
    
    betas.forEach(b => {
      if (b.route_id && routeIdsSeen.has(b.route_id)) return;
      if (b.route_id) routeIdsSeen.add(b.route_id);
      
      gradeCounts[b.grade] = (gradeCounts[b.grade] || 0) + 1;
    });
    
    const progress = progressDefs.map(p => ({
      grade: p.grade,
      required_count: p.required_count,
      current_count: gradeCounts[p.grade] || 0
    }));
    
    res.json(progress);
  });

  app.get('/api/sent/stats', (req, res) => {
    const gymStats = db.prepare('SELECT gym, COUNT(*) as count FROM sent GROUP BY gym').all();
    const gradeStats = db.prepare('SELECT grade, COUNT(*) as count FROM sent GROUP BY grade').all();
    
    // Process holds and movements
    const allSent = db.prepare('SELECT holds, movements, styles, angles, created_at FROM sent').all() as any[];
    
    const holdsCount: Record<string, number> = {};
    const movementCount: Record<string, number> = {};
    const styleCount: Record<string, number> = {};
    const angleCount: Record<string, number> = {};
    const monthlyCount: Record<string, number> = {};

    allSent.forEach(sent => {
      if (sent.holds) {
        try {
          const holds = JSON.parse(sent.holds);
          holds.forEach((h: string) => holdsCount[h] = (holdsCount[h] || 0) + 1);
        } catch (e) {}
      }
      if (sent.movements) {
        try {
          const movements = JSON.parse(sent.movements);
          movements.forEach((m: string) => movementCount[m] = (movementCount[m] || 0) + 1);
        } catch (e) {}
      }
      if (sent.styles) {
        try {
          const styles = JSON.parse(sent.styles);
          styles.forEach((s: string) => styleCount[s] = (styleCount[s] || 0) + 1);
        } catch (e) {}
      }
      if (sent.angles) {
        try {
          const angles = JSON.parse(sent.angles);
          angles.forEach((a: string) => angleCount[a] = (angleCount[a] || 0) + 1);
        } catch (e) {}
      }
      if (sent.created_at) {
        const month = sent.created_at.substring(0, 7); // YYYY-MM
        monthlyCount[month] = (monthlyCount[month] || 0) + 1;
      }
    });

    res.json({ gymStats, gradeStats, holdsCount, movementCount, styleCount, angleCount, monthlyCount });
  });

  app.get('/api/sent', (req, res) => {
    // Combine sent and beta_routes for the user, deduplicating by route_id if possible
    const sent = db.prepare('SELECT * FROM sent ORDER BY created_at DESC').all() as any[];
    const betas = db.prepare('SELECT * FROM beta_routes ORDER BY created_at DESC').all() as any[];
    
    const combined: any[] = [];
    const routeIdsSeen = new Set<number>();
    
    // First add sent records
    sent.forEach(s => {
      let routeId = null;
      if (s.notes && s.notes.startsWith('Sent route ')) {
        routeId = parseInt(s.notes.replace('Sent route ', ''));
      }
      
      let holdsMarkers = [];
      if (routeId) {
        routeIdsSeen.add(routeId);
        const route = db.prepare('SELECT * FROM routes WHERE id = ?').get(routeId) as any;
        if (route) {
          // Sync data from original route
          s.grade = route.grade;
          s.routesetter = route.routesetter;
          s.description = route.description;
          s.holds = route.holds;
          s.movements = route.movements;
          s.styles = route.styles;
          s.angles = route.angles;
          s.image_url = route.image_url;
          if (route.holds_markers) {
            holdsMarkers = JSON.parse(route.holds_markers);
          }
        }
      }
      
      combined.push({
        ...s,
        original_route_id: routeId,
        holds: typeof s.holds === 'string' ? JSON.parse(s.holds) : (s.holds || []),
        movements: typeof s.movements === 'string' ? JSON.parse(s.movements) : (s.movements || []),
        styles: typeof s.styles === 'string' ? JSON.parse(s.styles) : (s.styles || []),
        angles: typeof s.angles === 'string' ? JSON.parse(s.angles) : (s.angles || []),
        holds_markers: holdsMarkers,
        flash: Boolean(s.flash),
        type: 'sent'
      });
    });
    
    // Then add beta records if they don't duplicate a route_id
    betas.forEach(b => {
      if (b.route_id && routeIdsSeen.has(b.route_id)) {
        // Skip, already counted from sent
        return;
      }
      
      let holdsMarkers = b.route_markers ? JSON.parse(b.route_markers) : [];
      let gym = b.gym;
      let grade = b.grade;
      let routesetter = '';
      let description = '';
      let holds = [];
      let movements = [];
      let styles = [];
      let angles = [];

      if (b.route_id) {
        routeIdsSeen.add(b.route_id);
        const route = db.prepare('SELECT * FROM routes WHERE id = ?').get(b.route_id) as any;
        if (route) {
          gym = route.gym_name || gym;
          grade = route.grade;
          routesetter = route.routesetter;
          description = route.description;
          holds = route.holds ? JSON.parse(route.holds) : [];
          movements = route.movements ? JSON.parse(route.movements) : [];
          styles = route.styles ? JSON.parse(route.styles) : [];
          angles = route.angles ? JSON.parse(route.angles) : [];
          if (route.holds_markers) {
            holdsMarkers = JSON.parse(route.holds_markers);
          }
        }
      }
      
      combined.push({
        id: `beta_${b.id}`,
        original_route_id: b.route_id,
        user_id: b.user_id,
        grade: grade,
        gym: gym,
        movement: '',
        routesetter: routesetter,
        description: description,
        flash: Boolean(b.flash),
        notes: b.route_id ? `Beta for route ${b.route_id}` : 'Beta upload',
        holds: holds,
        movements: movements,
        styles: styles,
        angles: angles,
        image_url: b.image_url,
        video_url: b.video_url,
        holds_markers: holdsMarkers,
        created_at: b.created_at,
        type: 'beta'
      });
    });
    
    combined.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    
    res.json(combined);
  });

  app.post('/api/sent', (req, res) => {
    const { grade, gym, movement, routesetter, flash, notes, holds, movements, styles, angles, image_url, video_url } = req.body;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    
    const stmt = db.prepare(`
      INSERT INTO sent (user_id, grade, gym, movement, routesetter, flash, notes, holds, movements, styles, angles, image_url, video_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const info = stmt.run(
      user.id,
      grade,
      gym,
      movement,
      routesetter,
      flash ? 1 : 0,
      notes,
      JSON.stringify(holds || []),
      JSON.stringify(movements || []),
      JSON.stringify(styles || []),
      JSON.stringify(angles || []),
      image_url,
      video_url
    );
    
    const newSent = db.prepare('SELECT * FROM sent WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(newSent);
  });

  app.delete('/api/sent/:id', (req, res) => {
    const sentId = req.params.id;
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number };
    
    const sent = db.prepare('SELECT user_id FROM sent WHERE id = ?').get(sentId) as { user_id: number };
    if (!sent || sent.user_id !== user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    db.prepare('DELETE FROM sent WHERE id = ?').run(sentId);
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
