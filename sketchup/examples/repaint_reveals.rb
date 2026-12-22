# Repaints window and door "reveals" (the sill, head and jamb faces inside the wall thickness)
# that carry the EXTERIOR material, so they don't show siding color from inside the room.
# How it finds them: faces painted with EXTERIOR_MATERIAL whose normal is horizontal or
# vertical and whose depth (shorter side) is about one wall thickness.
log = File.open('__LOG__', 'w')
m = Sketchup.active_model
EXTERIOR_MATERIAL = 'Siding' # the material name on your outside walls
TRIM_MATERIAL = 'Trim White' # what the reveals should be
WALL_MIN = 0.07.m # thinnest wall you have (allow thin walls; 0.09 m is common)
WALL_MAX = 0.35.m
ext = m.materials[EXTERIOR_MATERIAL]
if ext.nil?
  log.puts "ERROR no material named #{EXTERIOR_MATERIAL}"
else
  trim = m.materials[TRIM_MATERIAL] || m.materials.add(TRIM_MATERIAL)
  trim.color = Sketchup::Color.new(245, 245, 240) if trim.texture.nil?
  n = 0
  visit = lambda do |ents, seen|
    ents.each do |e|
      if e.is_a?(Sketchup::Face) && (e.material == ext || e.back_material == ext)
        bb = e.bounds
        dims = [bb.width, bb.height, bb.depth].sort
        if dims[1] >= WALL_MIN && dims[1] <= WALL_MAX && dims[0] < 0.01.m
          e.material = trim
          e.back_material = trim
          n += 1
        end
      elsif e.is_a?(Sketchup::Group)
        visit.call(e.entities, seen)
      elsif e.is_a?(Sketchup::ComponentInstance) && !seen[e.definition]
        seen[e.definition] = true
        visit.call(e.definition.entities, seen)
      end
    end
  end
  m.start_operation('repaint reveals', true)
  begin
    visit.call(m.entities, {})
  ensure
    m.commit_operation
  end
  log.puts "repainted #{n} reveal faces; check a few windows from inside before you save"
end
log.puts 'done'
log.close
