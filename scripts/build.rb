# One build step. Run from the tool folder:  ruby scripts/build.rb
#  1. Copies the Meta dummy data this bot needs into data/ (Meta only: no Google or YouTube rows)
#  2. Makes sure feed/feed.json exists
#  3. Builds preview/standalone.html (the demo feed page with code + data inside; opens by double-click)
require 'json'
require 'fileutils'
Encoding.default_external = Encoding::UTF_8
Encoding.default_internal = Encoding::UTF_8

root = File.expand_path('..', __dir__)
shared = File.expand_path('../data/clean', root)
path = ->(rel) { File.join(root, rel) }

# 1. Data
FileUtils.mkdir_p(path.('data'))
codes = File.read(File.join(shared, 'dim_tracking_codes.csv')).lines
head = codes.first.strip.split(',')
plat = head.index('platform') or raise 'platform column missing'
codes_meta = [codes.first] + codes.drop(1).select { |l| l.split(',')[plat] == 'Meta' }
meta_codes = codes_meta.drop(1).map { |l| l.split(',').first }
meta = File.read(File.join(shared, 'meta_daily.csv')).lines
unknown = meta.drop(1).map { |l| l.split(',')[1] }.uniq - meta_codes
raise "meta_daily has codes missing from the code list: #{unknown.first(5).join(', ')}" unless unknown.empty?
data = { 'meta_daily.csv' => meta.join, 'dim_tracking_codes.csv' => codes_meta.join }
data.each { |name, text| File.write(path.("data/#{name}"), text) }
puts "data/: #{meta.size - 1} Meta ad-day rows, #{codes_meta.size - 1} Meta ad codes"

# 2. Feed
FileUtils.mkdir_p(path.('feed'))
feed_file = path.('feed/feed.json')
File.write(feed_file, JSON.pretty_generate({ 'posts' => [] }) + "\n") unless File.exist?(feed_file)

# 3. Standalone demo page
if File.exist?(path.('index.html'))
  safe = ->(s) { s.gsub('</', '<\/') }
  page = File.read(path.('index.html'))
  %w[settings bot demo].each do |name|
    tag = %(<script src="src/#{name}.js"></script>)
    raise "#{tag} not found in index.html" unless page.include?(tag)
    page = page.sub(tag) { "<script>\n#{safe.(File.read(path.("src/#{name}.js")))}\n</script>" }
  end
  marker = '<script id="app">'
  raise "#{marker} not found in index.html" unless page.include?(marker)
  page = page.sub(marker) do
    "<script>window.AP_DATA = #{safe.(JSON.generate(data))};\n" \
    "window.AP_FEED = #{safe.(File.read(feed_file))};</script>\n#{marker}"
  end
  FileUtils.mkdir_p(path.('preview'))
  File.write(path.('preview/standalone.html'), page)
  puts "preview/standalone.html: #{(page.bytesize / 1024.0 / 1024).round(1)} MB"
end
