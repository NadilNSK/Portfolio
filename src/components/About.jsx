import { aboutData } from '../data/portfolioData';

export default function About() {
  const paragraphs = String(aboutData.description || '')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <section className="about" id="about">
      <div className="about-info">
        <h2 className="heading">About <span>Me</span></h2>
        <h3>{aboutData.role}</h3>
        {paragraphs.map((paragraph, idx) => (
          <p key={idx}>{paragraph}</p>
        ))}
        <a href="#" className="btn">Read More</a>
      </div>
    </section>
  );
}
