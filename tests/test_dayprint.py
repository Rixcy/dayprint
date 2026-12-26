import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'skills' / 'printing-the-day' / 'scripts'))

import dayprint
import press
import wire


NOW = datetime(2026, 3, 30, 9, tzinfo=timezone.utc)
CONFIG = {
    'title': 'The Gazette', 'timezone': 'Europe/London', 'layout': 'broadsheet',
    'window': 'yesterday', 'sources': {'github': 'my reviews in example/reader'},
}
REVIEW = {'source': 'github', 'title': 'The reader is ready', 'text': 'Your final review cleared the release.'}


class RenderTest(unittest.TestCase):
    def render(self, **changes):
        story = {'section': 'Field notes', 'title': 'An earlier report </script>',
                 'date': '2024-02-28', 'byline': 'Correspondent', 'url': 'https://example.org/report',
                 'via': {'byline': 'Roundup', 'url': 'https://example.org/roundup'}, **changes}
        draft = {'day': '2024-02-29', 'title': 'News & Views', 'stories': [story], 'desk': 'private notes'}
        with tempfile.TemporaryDirectory() as folder:
            result = subprocess.run([sys.executable, '-B', dayprint.__file__, 'render'],
                                    input=json.dumps(draft).encode(), capture_output=True,
                                    env={**os.environ, 'DAYPRINT_HOME': folder})
            self.assertEqual(list(Path(folder).iterdir()), [])
            return result

    def test_render_reprints_an_old_clipping_without_setup_or_an_archive(self):
        result = self.render()
        self.assertEqual(result.returncode, 0, result.stderr)
        page = result.stdout.decode()
        self.assertTrue(page.startswith('<!doctype html>'))
        self.assertIn('News &amp; Views · 2024-02-29', page)
        self.assertIn('https://example.org/report', page)
        self.assertIn('https://example.org/roundup', page)
        self.assertNotIn('private notes', page)
        self.assertNotIn('An earlier report </script>', page)

    def test_bad_credits_never_produce_a_partial_paper(self):
        for change in [{'url': 'javascript:alert(1)'}, {'date': '2024-03-01'},
                       {'via': {'byline': 'Roundup', 'url': 'https://user@example.org'}}]:
            with self.subTest(change=change):
                result = self.render(**change)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(result.stdout, b'')
                self.assertNotIn(b'Traceback', result.stderr)


class DayprintTest(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        folder = patch.object(press, 'HOME', Path(home.name))
        folder.start()
        self.addCleanup(folder.stop)
        self.db = press.connect()
        self.addCleanup(self.db.close)

    def print_review(self, action=None, now=NOW, **extra):
        job = press.plan(self.db, action, now)
        return press.publish(self.db, action, {'target': job['target'], 'stories': [REVIEW], **extra}, now)

    def test_first_run_and_source_boundaries(self):
        self.assertEqual(press.publish(self.db, now=NOW), {'state': 'setup'})
        for sources in ({}, {'github': '   '}, {'arbitrary': 'https://example.org'}):
            with self.assertRaises(ValueError):
                press.save(self.db, {**CONFIG, 'sources': sources})
        press.save(self.db, CONFIG)
        with self.assertRaisesRegex(ValueError, 'agent'):
            press.publish(self.db, now=NOW)
        with self.assertRaisesRegex(ValueError, 'enabled source'):
            self.print_review(stories=[{**REVIEW, 'source': 'slack'}])
        self.assertEqual(press.plan(self.db, now=NOW)['edition'], 1)

    def test_local_dates_follow_midnight_and_daylight_saving(self):
        press.save(self.db, CONFIG)
        job = press.plan(self.db, now=NOW)
        self.assertEqual(job['work']['from'], '2026-03-29T00:00:00+00:00')
        self.assertEqual(job['work']['until'], '2026-03-30T00:00:00+01:00')
        press.save(self.db, {**CONFIG, 'window': 'today'})
        job = press.plan(self.db, now=NOW.replace(hour=23, minute=7))
        self.assertEqual(job['day'], '2026-03-31')
        self.assertEqual(job['work']['until'], '2026-03-31T00:07:00+01:00')

    def test_repeat_update_new_preview_and_daily(self):
        press.save(self.db, CONFIG)
        first = self.print_review()
        choice = press.publish(self.db, now=NOW)
        self.assertEqual(choice['choices'], ['update', 'new', 'tomorrow'])
        self.assertEqual(press.publish(self.db, 'daily', now=NOW)['state'], 'skipped')
        second = self.print_review('new')
        self.assertEqual(second['edition'], 2)
        changed = self.print_review('update', stories=[{**REVIEW, 'text': 'The release is live.'}])
        self.assertEqual(changed['id'], second['id'])
        self.assertEqual(press.issue(self.db, first['id'])['stories'][0]['text'], REVIEW['text'])
        self.assertEqual(press.issue(self.db, second['id'])['stories'][0]['text'], 'The release is live.')
        preview = self.print_review('tomorrow', stories=[{**REVIEW, 'text': 'A release is planned for noon.'}])
        self.assertEqual(preview['day'], '2026-03-31')
        self.assertTrue(preview['preview'])
        tomorrow = NOW + timedelta(days=1)
        actual = self.print_review('daily', tomorrow)
        self.assertFalse(actual['preview'])
        self.assertEqual(actual['edition'], 2)
        self.assertTrue(press.issue(self.db, preview['id'])['preview'])
        self.assertEqual(press.plan(self.db, 'daily', tomorrow)['state'], 'skipped')

    def test_changed_consent_and_superseded_drafts_cannot_overwrite(self):
        press.save(self.db, CONFIG)
        old = press.plan(self.db, now=NOW)['target']
        press.save(self.db, {**CONFIG, 'sources': {'github': 'only example/mobile'}})
        with self.assertRaisesRegex(ValueError, 'fresh brief'):
            press.publish(self.db, None, {'target': old, 'stories': [REVIEW]}, NOW)
        self.print_review()
        old = press.plan(self.db, 'update', NOW)['target']
        self.print_review('update')
        with self.assertRaisesRegex(ValueError, 'fresh brief'):
            press.publish(self.db, 'update', {'target': old, 'stories': [REVIEW]}, NOW)

    def test_offline_paper_contains_no_preferences_or_executable_copy(self):
        press.save(self.db, {**CONFIG, 'focus': 'personal note', 'title': 'News & Views'})
        self.print_review(stories=[{**REVIEW, 'text': '</script><img src=x>'}])
        page = dayprint.standalone(press.issue(self.db)).decode()
        self.assertNotIn('</script><img', page)
        self.assertNotIn('my reviews in example/reader', page)
        self.assertNotIn('personal note', page)
        self.assertIn('data:image/webp;base64,', page)
        self.assertIn('data:font/woff2;base64,', page)
        self.assertNotIn('url("assets/', page)

    def test_full_comic_download_includes_a_different_panel_for_each_story(self):
        press.save(self.db, {**CONFIG, 'layout': 'comic'})
        stories = [{**REVIEW, 'title': f'Update {i}'} for i in range(10)]
        self.print_review(stories=stories)
        page = dayprint.standalone(press.issue(self.db))
        panels = re.findall(rb'data:image/webp;base64,[A-Za-z0-9+/=]+', page)
        self.assertEqual(len(set(panels)), len(stories))

    def test_untrusted_links_and_future_publications(self):
        press.save(self.db, {**CONFIG, 'sources': {'world': ''}})
        story = {**REVIEW, 'source': 'world', 'byline': 'Example', 'date': '2026-03-30', 'url': 'https://example.org/report'}
        for change in ({'url': 'javascript:alert(1)'}, {'url': 'https://name@example.org'},
                       {'date': '2026-03-31'}, {'date': '2026-01-01'}, {'url': ''}):
            with self.assertRaises(ValueError):
                self.print_review(stories=[{**story, **change}])

    @patch('wire.read_feed')
    def test_public_reader_ranks_keywords_and_protects_work_on_update(self, read_feed):
        press.save(self.db, {**CONFIG, 'sources': {'github': 'my reviews', 'tech': ''}, 'focus': 'rail and the sea'})
        item = {'byline': 'BBC Technology', 'source': 'tech', 'date': '2026-03-30', 'text': 'A report.'}
        read_feed.return_value = [
            {**item, 'title': 'The year and its highlights', 'url': 'https://www.bbc.com/a'},
            {**item, 'title': 'Rail timetable changes', 'url': 'https://www.bbc.com/b'},
        ]
        first = press.publish(self.db, now=NOW)
        self.assertEqual(first['sources'], {'github': 'agent required', 'tech': 'read'})
        self.assertEqual(press.issue(self.db)['stories'][0]['title'], 'Rail timetable changes')
        read_feed.return_value.append({**item, 'title': 'New phones', 'url': 'https://www.bbc.com/c'})
        press.publish(self.db, 'new', now=NOW)
        self.assertEqual(press.issue(self.db)['stories'][0]['title'], 'New phones')
        self.print_review('new')
        with self.assertRaisesRegex(ValueError, 'drop private coverage'):
            press.publish(self.db, 'update', now=NOW)
        self.assertEqual(press.issue(self.db)['stories'][0]['source'], 'github')

    def test_rss_and_atom_freshness_and_provenance(self):
        entry = ElementTree.fromstring('''<entry xmlns="http://www.w3.org/2005/Atom">
          <published>2026-03-30T08:30:00Z</published><title>v3</title>
          <link href="https://github.com/anthropics/claude-code/releases/tag/v3"/>
          <content>&lt;li&gt;Added &lt;b&gt;rail&lt;/b&gt; mode.&lt;/li&gt;</content></entry>''')
        story = wire.item_story(entry, 'ai', 'Claude Code', NOW)
        self.assertEqual(story['text'], 'Added rail mode.')
        item = ElementTree.fromstring('''<item><title>News</title><description>New report</description>
          <pubDate>Mon, 30 Mar 2026 08:59:00 GMT</pubDate><link>https://www.bbc.com/news/1</link></item>''')
        self.assertEqual(wire.item_story(item, 'world', 'BBC World', NOW)['date'], '2026-03-30')
        for when in (NOW - timedelta(minutes=2), NOW + timedelta(days=7)):
            self.assertIsNone(wire.item_story(item, 'world', 'BBC World', when))
        item.find('link').text = 'https://other.example/news'
        self.assertIsNone(wire.item_story(item, 'world', 'BBC World', NOW))
