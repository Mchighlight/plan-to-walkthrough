# Lists top-level groups/components whose bounds touch a box (metres). Use it to see what a
# room contains before making a room-only copy, or to find stray objects.
log = File.open('__LOG__', 'w')
m = Sketchup.active_model
BOX_MIN = [0.m, 0.m, 0.m]
BOX_MAX = [5.m, 4.m, 3.m]
box = Geom::BoundingBox.new
box.add(BOX_MIN, BOX_MAX)
hits = m.entities.select { |e| e.respond_to?(:bounds) && (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)) && !box.intersect(e.bounds).empty? }
hits.each do |e|
  name = e.is_a?(Sketchup::Group) ? e.name : "#{e.definition.name} #{e.name}"
  log.puts "#{e.class.name.split('::').last}\t#{name}\t#{e.bounds.min.to_a.map { |v| v.to_m.round(2) }} .. #{e.bounds.max.to_a.map { |v| v.to_m.round(2) }}"
end
log.puts "#{hits.size} objects in box"
log.puts 'done'
log.close
