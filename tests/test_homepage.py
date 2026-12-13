from pathlib import Path
import re
import unittest


class HomepageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = Path(__file__).parents[1]
        cls.html = (cls.root / "index.html").read_text(encoding="utf-8")

    def test_working_papers_are_removed(self):
        self.assertNotIn('id="working-papers"', self.html)
        self.assertNotIn('class="publications working-papers"', self.html)
        for title in (
            'Fine-Tuning Is Not Geometry: Teaching a Vision\u2013Language Model to See Camera Motion',
            'Urban Livability Through Synergy: Unraveling the Evolutionary Characteristics and Configurations of the Coordinated Development of Basic Public Services and Urbanization',
        ):
            self.assertNotIn(title, self.html)
        for old_title in ('Causal-OPD', 'VUG-RAG', 'ReCam-VL', 'IUT-Plug', 'KGPI'):
            self.assertNotIn(old_title, self.html)

    def test_news_section_and_navigation_are_removed(self):
        self.assertNotIn('id="news"', self.html)
        self.assertNotIn('href="#news"', self.html)
        self.assertNotIn("<h2>News</h2>", self.html)

    def test_patent_display_is_removed_and_other_content_retained(self):
        self.assertNotIn("Selected Patents", self.html)
        self.assertNotIn("Chinese invention patent", self.html)
        for text in ("MIAIA", 'id="site-activity"'):
            self.assertIn(text, self.html)

    def test_published_and_accepted_papers_are_retained(self):
        self.assertIn("Unspoken Details:", self.html)
        self.assertIn("Emission-GPT:", self.html)
        self.assertIn('href="https://doi.org/10.1145/3769534.3769595"', self.html)
        self.assertIn("Environmental Science &amp; Technology</em>. <span class=\"badge\">Accepted", self.html)

    def test_selected_publications_share_one_list(self):
        section = self.html.split('<section id="publications">', 1)[1].split("</section>", 1)[0]
        self.assertEqual(section.count('<ol class="publications"'), 1)
        self.assertNotIn("<h3>", section)
        self.assertNotIn("How Do Firms Substantiate Their ESG Commitments?", section)
        for text in (
            "Can Large Language Models Become Reliable Silicon Respondents?",
            "Understanding Generational Shifts and Democratic Support in China:",
            "Emission-GPT:",
            "10.68079/qqesgcxxb.2026.1.01",
            'href="https://doi.org/10.1080/10670564.2025.2597751"',
        ):
            self.assertIn(text, section)

    def test_q1_venues_are_first_and_use_jcr_categories(self):
        section = self.html.split('<section id="publications">', 1)[1].split("</section>", 1)[0]
        first, second = re.findall(r"<li>(.*?)</li>", section, flags=re.DOTALL)[:2]
        self.assertIn("Environmental Science &amp; Technology", first)
        self.assertIn('title="2025 JCR: Environmental Sciences">JCR Q1', first)
        self.assertIn("Journal of Contemporary China", second)
        self.assertIn('title="2025 JCR: Area Studies">JCR Q1', second)

    def test_navigation_has_no_missing_targets(self):
        targets = set(re.findall(r'\bid="([^"]+)"', self.html))
        links = re.findall(r'href="#([^"]+)"', self.html)
        self.assertTrue(links)
        self.assertTrue(set(links).issubset(targets))

    def test_private_projects_are_not_linked_from_the_homepage(self):
        for name in ("AgenticVideoRAG-public", "factor_mining-rag",
                     "PublicAdmin-Supervisor-Skills-CN", "academic-beamer-loop"):
            self.assertNotIn(f"https://github.com/Lam810/{name}", self.html)

    def test_retained_ascend_projects_are_still_present(self):
        for name in ("cantonese-llm-lab", "NexusFlow"):
            self.assertIn(f"https://github.com/Lam810/{name}", self.html)

    def test_public_video_models_and_benchmark_are_linked(self):
        self.assertIn("<h2>Code and Models</h2>", self.html)
        for name in ("V-JEPA2.1-Ascend", "CameraJev-4B", "CameraJev-9B",
                     "Qwen3-VL-8B-long-camera-motion"):
            self.assertIn(f'href="https://huggingface.co/Zeteng/{name}"', self.html)
        self.assertIn('href="https://huggingface.co/datasets/Zeteng/longform-camera-motion-bench"', self.html)

    def test_model_attribution_and_access_limits_are_explicit(self):
        for text in ("Meta's V-JEPA 2.1", "not a newly trained model",
                     "adapts VideoJev-4B", "code derived from VideoJev",
                     "non-commercial research", "Request Access"):
            self.assertIn(text, self.html)
        self.assertNotIn("https://huggingface.co/DarkUnitLab/", self.html)

    def test_benchmark_previews_have_source_credit_and_local_posters(self):
        previews = re.findall(r'data-animation="(assets/benchmark-previews/[^"]+\.gif)"', self.html)
        self.assertEqual(len(previews), 3)
        camera_jev = self.html.split('>CameraJev</a>', 1)[1].split('</li>', 1)[0]
        self.assertIn('id="camera-motion-examples"', camera_jev)
        self.assertEqual(camera_jev.count('data-animation='), 3)
        for text in ("Camera-Motion Evaluation Examples", ">Credits</a>", "Pause GIFs"):
            self.assertNotIn(text, self.html)
        credit_path = "assets/benchmark-previews/credits.html"
        self.assertNotIn('class="benchmark-credit"', self.html)
        credit = (self.root / credit_path).read_text(encoding="utf-8")
        self.assertIn('href="../../index.html#camera-motion-examples"', credit)
        for target in ("pan-right", "truck-left", "dolly-in"):
            self.assertIn(f'href="{credit_path}#{target}"', camera_jev)
            self.assertIn(f'id="{target}"', credit)
        self.assertIn('href="https://huggingface.co/datasets/syCen/Videos4CameraBench"', credit)
        self.assertIn('href="https://creativecommons.org/licenses/by/4.0/"', credit)
        self.assertIn("CameraBench (Cen et al.)", credit)
        self.assertIn("trimmed, resized, and converted to looping GIFs", credit)
        for preview in previews:
            gif = self.root / preview
            self.assertEqual(gif.read_bytes()[:6], b"GIF89a")
            poster = gif.with_suffix(".jpg")
            self.assertIn(poster.relative_to(self.root).as_posix(), self.html)
            self.assertTrue(poster.is_file())


if __name__ == "__main__":
    unittest.main()
