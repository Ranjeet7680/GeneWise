/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

const redis = require('redis');
const config = require('./config');

const memoryStore = new Map();
let redisConnected = false;
let redisErrorLogged = false;

const client = redis.createClient({
  socket: {
    host: config.redisHost,
    port: Number(config.redisPort) || 6379,
    connectTimeout: 800,
    reconnectStrategy: () => false,
  }
});

client.on('ready', () => {
  redisConnected = true;
});

client.on('end', () => {
  redisConnected = false;
});

client.on('error', (err) => {
  redisConnected = false;
  if (!redisErrorLogged) {
    redisErrorLogged = true;
    console.warn(
      `[WhatsApp Cache] Redis (${config.redisHost}:${config.redisPort}) unavailable (${err.message}); using built-in TTL memory store.`
    );
  }
});

// Connect non-blocking; if Redis isn't running locally, fall back transparently to memoryStore
if (process.env.NODE_ENV !== "test") {
  client.connect().catch(() => {
    redisConnected = false;
  });
}

function pruneExpired(key) {
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    memoryStore.delete(key);
    return null;
  }
  return entry;
}

module.exports = class Cache {
  static getBackendMode() {
    return redisConnected ? "redis" : "memory";
  }

  static clearMemory() {
    memoryStore.clear();
  }

  static async insert(key) {
    if (redisConnected) {
      await client.set(key, "");
      await client.expire(key, 15);
      return;
    }
    memoryStore.set(key, {
      value: "",
      expiresAt: Date.now() + 15_000,
    });
  }

  static async remove(key) {
    if (redisConnected) {
      const resp = await client.del(key);
      return resp > 0;
    }
    const existing = pruneExpired(key);
    if (!existing) return false;
    return memoryStore.delete(key);
  }

  static async setJson(key, value, ttlSeconds = 300) {
    const serialized = JSON.stringify(value);
    if (redisConnected) {
      await client.set(key, serialized, { EX: ttlSeconds });
      return;
    }
    memoryStore.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  static async getJson(key) {
    if (redisConnected) {
      const raw = await client.get(key);
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }
    const entry = pruneExpired(key);
    if (!entry) return null;
    try {
      return JSON.parse(entry.value);
    } catch {
      return null;
    }
  }

  static async deleteKey(key) {
    return this.remove(key);
  }

  static async ttl(key) {
    if (redisConnected) {
      return await client.ttl(key);
    }
    const entry = pruneExpired(key);
    if (!entry || !entry.expiresAt) return -2;
    return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }
};
