import { heroData } from '../data/portfolioData';
import InteractivePortrait from './InteractivePortrait';
import AnimatedJobTitle from './AnimatedJobTitle';

export default function Hero() {
  return (
    <>
      <div className="bars-animation">
        {[6, 5, 4, 3, 2, 1].map((i) => (
          <div key={i} className="bar" style={{ "--i": i }}></div>
        ))}
      </div>

      <section className="home" id="home">
        <div className="home-info">
          <h1>{heroData.name}</h1>
          <p>{heroData.description}</p>
          <div className="btn-sci">
            <a href={heroData.cvUrl} download={heroData.cvFilename} type="application/pdf" className="btn">Download CV</a>
            <div className="sci">
              {heroData.socials.map((social, idx) => (
                <a
                  key={idx}
                  href={social.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social.icon.replace('bx bxl-', '')}
                >
                  <i className={social.icon}></i>
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="home-img">
          <div className="hero-visual-cluster">
            <InteractivePortrait alt={`Profile of ${heroData.name}`} />
            <AnimatedJobTitle titles={heroData.jobTitles} />
          </div>
        </div>
      </section>
    </>
  );
}
