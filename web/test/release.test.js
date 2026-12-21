// The release notes sent to Google Play with each build live in release-notes/whatsnew-en-US. These checks run with the page
// tests, so CI fails before a release can go out with empty, too-long or out-of-date notes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const notes = fs.readFileSync(path.join(root, 'release-notes', 'whatsnew-en-US'), 'utf8').replace(/\s+$/, '');
const gradle = fs.readFileSync(path.join(root, 'app', 'build.gradle.kts'), 'utf8');
const version = /val appVersionName = "([^"]+)"/.exec(gradle)[1];

test('the release notes are not empty and fit Google Play\'s 500 character limit', () => {
  assert.ok(notes.length > 20, `only ${notes.length} characters`);
  assert.ok([...notes].length <= 500, `${[...notes].length} characters (Play allows 500)`);
});

test('the release notes are for the version being built', () => {
  assert.match(notes.split('\n')[0], new RegExp(`\\b${version.replace(/\./g, '\\.')}\\b`), `the first line should mention ${version}: "${notes.split('\n')[0]}"`);
});

test('the release notes are plain text with bullet points, no tags or markdown headings', () => {
  assert.doesNotMatch(notes, /<[a-z\/]/i, 'no tags');
  assert.doesNotMatch(notes, /^#/m, 'no markdown headings');
  assert.ok(notes.split('\n').slice(1).every(line => line.trim() === '' || line.startsWith('\u2022 ')), 'each line after the first is a bullet');
});

test('the upload step sends the release notes folder to Play', () => {
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'build.yml'), 'utf8');
  assert.match(workflow, /whatsNewDirectory: release-notes/);
});

test('the upload step uses the newer "tracks" setting, not the retired "track"', () => {
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'build.yml'), 'utf8');
  assert.match(workflow, /^\s+tracks: \$\{\{ vars\.PLAY_TRACK \|\| 'internal' \}\}/m);
  assert.doesNotMatch(workflow, /^\s+track: /m, 'the old setting is gone');
});
