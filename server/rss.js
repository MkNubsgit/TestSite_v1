"use strict";

const fs = require("fs");
const { XMLParser, XMLBuilder } = require("fast-xml-parser");

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  cdataPropName: "__cdata",
  trimValues: false,
  parseTagValue: false,
});

const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  cdataPropName: "__cdata",
  format: true,
  indentBy: "  ",
  processEntities: true,
  suppressEmptyNode: false,
});

function readFeed(filePath) {
  const xml = fs.readFileSync(filePath, "utf8");
  const parsed = parser.parse(xml);
  return parsed;
}

function writeFeed(filePath, feedObj) {
  const xml = builder.build(feedObj);
  const out = '<?xml version="1.0" encoding="UTF-8"?>\n' + xml.replace(/^<\?xml[^>]*\?>\n?/, "");
  fs.writeFileSync(filePath, out);
}

function toArray(x) {
  if (x == null) return [];
  return Array.isArray(x) ? x : [x];
}

function getItems(feedObj) {
  if (!feedObj.rss || !feedObj.rss.channel) return [];
  return toArray(feedObj.rss.channel.item);
}

function setItems(feedObj, items) {
  if (!feedObj.rss) feedObj.rss = {};
  if (!feedObj.rss.channel) feedObj.rss.channel = {};
  feedObj.rss.channel.item = items;
  return feedObj;
}

function descToText(item) {
  if (!item || item.description == null) return "";
  const d = item.description;
  if (typeof d === "string") return d;
  if (d.__cdata != null) return String(d.__cdata);
  return String(d);
}

function serializePost(post) {
  return {
    title: post.title,
    link: post.link || `https://mishaevans.com/#${post.guid}`,
    guid: { "@_isPermaLink": "false", "#text": post.guid },
    pubDate: post.pubDate,
    description: { __cdata: "\n        " + (post.body || "").replace(/\n/g, "\n        ") + "\n      " },
  };
}

function deserializePost(item) {
  const guidNode = item.guid;
  const guid = typeof guidNode === "object" && guidNode !== null ? guidNode["#text"] : guidNode;
  return {
    title: item.title || "",
    link: item.link || "",
    guid: guid || "",
    pubDate: item.pubDate || "",
    body: descToText(item).trim(),
  };
}

function listPosts(filePath) {
  const feed = readFeed(filePath);
  return getItems(feed).map(deserializePost);
}

function savePosts(filePath, posts) {
  const feed = readFeed(filePath);
  const items = posts.map(serializePost);
  setItems(feed, items);
  writeFeed(filePath, feed);
}

module.exports = {
  listPosts,
  savePosts,
};
