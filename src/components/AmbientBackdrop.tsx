/**
 * Spatial ambient wallpaper behind all Liquid Glass surfaces.
 * Provides luminous atmospheric colour orbs and a fine optical grid so every
 * WebGL2 GlassButton, GlassTabs lens, GlassCard and frosted surface has rich
 * depth and real geometry to refract at its rim.
 */
export default function AmbientBackdrop() {
  return (
    <div aria-hidden="true" className="ambient-backdrop">
      <div className="ambient-orb ambient-orb-1" />
      <div className="ambient-orb ambient-orb-2" />
      <div className="ambient-orb ambient-orb-3" />
      <div className="ambient-orb ambient-orb-4" />
      <div className="ambient-grid" />
    </div>
  )
}
