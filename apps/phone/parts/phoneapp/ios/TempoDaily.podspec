Pod::Spec.new do |s|
  s.name = 'TempoDaily'
  s.version = '1.0.0'
  s.summary = 'Local Tempo check-ins'
  s.author = 'Tempo'
  s.homepage = 'https://github.com/Levidavidspublic/tempo-rhythm'
  s.source = { :path => '.' }
  s.license = { :type => 'Proprietary' }
  s.platform = :ios, '15.1'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
