from pathlib import Path
import unittest


class HomepageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (Path(__file__).parents[1] / "index.html").read_text(encoding="utf-8")

    def test_shell_has_no_local_copy_of_content(self):
        for token in ('class="page"', 'class="bio"', 'class="publications"',
                      'class="project-title"', 'id="others"', 'id="site-activity"',
                      '<meta name="description"', '<script type="application/ld+json"'):
            self.assertNotIn(token, self.html)

    def test_fail_closed(self):
        self.assertIn('https://lam810-page-content-1dae710.am810-github-io.workers.dev/home', self.html)
        self.assertIn('cache: "no-store"', self.html)
        self.assertIn('response.status !== 200', self.html)
        self.assertIn('id="not-found"', self.html)
        self.assertIn('404 Not Found', self.html)
        self.assertNotIn("document.write(", self.html)

    def test_analytics_preserved(self):
        self.assertEqual(self.html.count("static.cloudflareinsights.com/beacon.min.js"), 1)
        self.assertEqual(self.html.count('import("./assets/activity.js")'), 1)
        self.assertEqual(self.html.count("startAnalytics();"), 1)
        start = self.html.index("if (!code) startAnalytics();")
        self.assertLess(self.html.index("replaceWith(page)"), start)
        self.assertLess(start, self.html.index('import("./assets/activity.js")'))


if __name__ == "__main__":
    unittest.main()
