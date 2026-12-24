import type {ReactNode} from 'react'
import {Button} from 'antd'
import {ArrowRightOutlined, ExperimentOutlined} from '@ant-design/icons'

type HeroProps = {
  onStart:()=>void
  onSample:()=>void
  formatLinks:{label:string;format:string;icon:ReactNode;tone:string;onClick:()=>void}[]
}

export default function ReefHero({onStart,onSample,formatLinks}:HeroProps) {
  return <section className="reef-hero" aria-labelledby="reef-title">
    <div className="hero-copy">
      <h1 id="reef-title"><span>Konversi berkas</span>{' '}<span>dalam satu tempat</span></h1>
      <p>Ubah dokumen, presentasi, gambar, dan data langsung dari browser. Pilih berkas, tentukan format, lalu unduh hasilnya.</p>
      <div className="hero-actions">
        <Button type="primary" size="large" onClick={onStart}>Mulai konversi <ArrowRightOutlined aria-hidden="true"/></Button>
        <Button size="large" icon={<ExperimentOutlined aria-hidden="true"/>} onClick={onSample}>Coba berkas contoh</Button>
      </div>
    </div>
    <div className="hero-formats">
      <ul aria-label="Format berkas populer">
        {formatLinks.map(({label,format,icon,tone,onClick})=><li key={label}>
          <button type="button" className="format-shortcut" onClick={onClick} aria-label={`${label} (${format})`}>
            <span className={`format-shortcut-icon ${tone}`}>{icon}</span>
            <span className="format-shortcut-text"><strong>{format}</strong><small>{label}</small></span>
          </button>
        </li>)}
      </ul>
    </div>
  </section>
}
