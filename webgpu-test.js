// Simple WebGPU test
console.log('Starting WebGPU test...');

if ('gpu' in navigator) {
  console.log('✅ WebGPU API available');

  navigator.gpu
    .requestAdapter()
    .then((adapter) => {
      if (adapter) {
        console.log('✅ Adapter obtained');
        console.log('Features:', Array.from(adapter.features));

        adapter
          .requestDevice()
          .then((device) => {
            console.log('✅ Device created');
            alert('WebGPU is working! Device: ' + device.constructor.name);
          })
          .catch((e) => {
            console.error('❌ Device creation failed:', e);
            alert('Device creation failed: ' + e.message);
          });
      } else {
        console.error('❌ No adapter');
        alert('No WebGPU adapter available');
      }
    })
    .catch((e) => {
      console.error('❌ Adapter request failed:', e);
      alert('Adapter request failed: ' + e.message);
    });
} else {
  console.error('❌ WebGPU not in navigator');
  alert('WebGPU not available in this browser');
}
