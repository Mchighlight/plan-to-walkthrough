# Saves a dated copy of the open model next to it before a big edit: <name>_before_<YYYYMMDD_HHMM>.skp
log = File.open('__LOG__', 'w')
m = Sketchup.active_model
if m.path.empty?
  log.puts 'ERROR the model has never been saved; save it first'
else
  stamp = Time.now.strftime('%Y%m%d_%H%M')
  copy = m.path.sub(/\.skp\z/i, "_before_#{stamp}.skp")
  ok = m.save_copy(copy)
  log.puts(ok ? "backup #{copy}" : 'ERROR save_copy failed')
end
log.puts 'done'
log.close
