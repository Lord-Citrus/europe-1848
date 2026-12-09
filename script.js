// =====================================================================
// script.js – makes the map interactive
//
// The big idea:
//   1. data/europe_1848.geojson holds the SHAPES (borders) of each state.
//   2. data/entities.json holds the INFORMATION about each state.
//   3. Both use the same "id" (e.g. "kingdom_of_france") so we can match them up.
// =====================================================================


// ---------- map ----------

const map = L.map('map', {
  minZoom: 4,
  maxZoom: 9,
  maxBounds: [[28, -25], [72, 60]],
  maxBoundsViscosity: 1.0   
}).setView([50, 15], 4);

// ---------- Colours and styles ----------

// normal look
function defaultStyle(feature) {
  return {
    fillColor: '#e8d9b5',
    fillOpacity: 1,
    color: '#5a4632',   
    weight: 1          
  };
}

// hover mouse
const hoverStyle = {
  fillColor: '#d9b77a',
  weight: 2
};

// selected
const selectedStyle = {
  fillColor: '#b5533c',
  weight: 2
};


// ---------- need later ----------

let entities = {};         // will hold everything from entities.json
let statesLayer = null;    // will hold the Leaflet layer with all the state shapes
let allShapes = [];        // EVERY clickable shape
let selectedShapes = [];   // the shapes that are currently highlighted


// ---------- info panel ----------


function showInfo(id) {
  const info = entities[id] || {
    name: 'No information yet',
    summary: 'Add an entry for "' + id + '" in entities.json.',
    key_events: []
  };

  document.getElementById('info-placeholder').hidden = true;
  document.getElementById('info-content').hidden = false;
  document.getElementById('info-panel').scrollTop = 0;

  document.getElementById('info-name').textContent = info.name;
  document.getElementById('info-local-name').textContent =
    (info.local_name && info.local_name !== info.name) ? info.local_name : '';
  document.getElementById('info-capital').textContent = info.capital || '—';
  document.getElementById('info-government').textContent = info.government || '—';
  document.getElementById('info-ruler').textContent = info.ruler || '—';
  document.getElementById('info-revolutionary-status').textContent =
    info.revolutionary_status || '—';

  document.getElementById('info-summary').textContent =
    info.summary || info.background || '—';

  const flag = document.getElementById('info-flag');
  if (info.flag) {
    flag.src = info.flag;                  
    flag.alt = 'Flag of ' + info.name;     
    flag.hidden = false;
    flag.onerror = function () {
      console.warn('Flag image not found: ' + info.flag);
      flag.hidden = true;
    };
  } else {
    flag.hidden = true;
    flag.removeAttribute('src');           
  }

  const parentText = document.getElementById('info-parent');
  parentText.innerHTML = '';                       // clear the old links
  const parents = getParents(id);
  if (parents.length > 0) {
    parentText.append('Part of: ');
    parents.forEach(function (parentId, index) {
      if (index > 0) {
        parentText.append(', ');                   
      }
      const link = document.createElement('a');
      link.href = '#';
      link.textContent = entities[parentId] ? entities[parentId].name : parentId;
      link.addEventListener('click', function (event) {
        event.preventDefault();                    
        selectEntity(parentId);
      });
      parentText.append(link);
    });
  }

  const keyEvents = info.key_events || info.events_1848 || [];
  const eventsList = document.getElementById('info-key-events');
  eventsList.innerHTML = '';                       
  if (keyEvents.length === 0) {
    eventsList.innerHTML = '<li>—</li>';
  }
  for (const eventText of keyEvents) {
    const li = document.createElement('li');
    li.textContent = eventText;
    eventsList.appendChild(li);
  }
}


// ---------- Selecting ----------

function getParents(id) {
  const parent = entities[id] ? entities[id].parent : null;
  if (!parent) {
    return [];                 
  }
  if (Array.isArray(parent)) {
    return parent;            
  }
  return [parent];            
}

function getParts(id) {
  let parts = [];
  for (const otherId in entities) {
    if (getParents(otherId).includes(id)) {
      parts.push(otherId);
      parts = parts.concat(getParts(otherId));
    }
  }
  return parts;
}

// puts the shape back to normal
function resetLayerStyle(shape) {
  shape.group.resetStyle(shape);
}

// Highlight 

function selectEntity(id) {
  for (const shape of selectedShapes) {
    resetLayerStyle(shape);
  }
  selectedShapes = [];

  const overlayShapes = allShapes.filter(function (shape) {
    return shape.feature.properties.id === id && shape.group !== statesLayer;
  });

  if (overlayShapes.length > 0) {
    
    for (const shape of overlayShapes) {
      if (!map.hasLayer(shape.group)) {
        shape.group.addTo(map);
      }
      shape.setStyle(shape.selectedStyle || selectedStyle);
      selectedShapes.push(shape);
    }
  } else {
  
    const idsToSelect = [id].concat(getParts(id));
    for (const shape of allShapes) {
    
      if (idsToSelect.includes(shape.feature.properties.id) && map.hasLayer(shape)) {
        shape.setStyle(shape.selectedStyle || selectedStyle);
        selectedShapes.push(shape);
      }
    }
  }

  // Show the info panel.
  showInfo(id);
}


// Go back to the welcome panel
function showWelcome() {
  for (const shape of selectedShapes) {
    resetLayerStyle(shape);
  }
  selectedShapes = [];
  document.getElementById('info-content').hidden = true;
  document.getElementById('info-placeholder').hidden = false;
  document.getElementById('info-panel').scrollTop = 0;
}

// start buttons
function setUpButtons() {
  const startButtons = document.querySelectorAll('.start-buttons button');
  for (const button of startButtons) {
    button.addEventListener('click', function () {
      selectEntity(button.dataset.id);
    });
  }
  document.getElementById('back-to-overview').addEventListener('click', showWelcome);
}


// ---------- individual happenings ----------

function onEachState(feature, layer) {
  const id = feature.properties.id;
  const name = entities[id] ? entities[id].name : feature.properties.name;

  //  popup
  layer.bindTooltip(name, { sticky: true });

  layer.on({
    mouseover: function () {
      if (!selectedShapes.includes(layer)) {
        layer.setStyle(layer.hoverStyle || hoverStyle); 
      }
    },
    mouseout: function () {
      if (!selectedShapes.includes(layer)) {
        resetLayerStyle(layer);          
      }
    },
    click: function () {
      selectEntity(id);
    }
  });
}


// ---------- load map ----------

async function loadMap() {
  const [landResponse, geoResponse, entitiesResponse] = await Promise.all([
    fetch('data/land.geojson'),
    fetch('data/europe_1848.geojson'),
    fetch('data/entities.json')
  ]);
  const land = await landResponse.json();
  const geojson = await geoResponse.json();
  entities = await entitiesResponse.json();

  L.geoJSON(land, {
    style: { fillColor: '#d6ccb4', fillOpacity: 1, stroke: false },
    interactive: false
  }).addTo(map);

  statesLayer = L.geoJSON(geojson, {
    style: defaultStyle,
    onEachFeature: onEachState
  }).addTo(map);

  statesLayer.eachLayer(function (shape) {
    shape.group = statesLayer;
    allShapes.push(shape);
  });

  await loadOverlays();

  setUpButtons();
}


// ---------- Extra layers ----------


const overlayFiles = [
  {
    label: 'German Confederation',
    file: 'data/german_confederation.geojson',
    clickable: true,
    style: {
      color: '#7a1f1f',      
      weight: 3,
      dashArray: '8 5',      
      fillColor: '#7a1f1f',
      fillOpacity: 0.25      
    },
    hoverStyle:    { fillOpacity: 0.4 },   
    selectedStyle: { fillOpacity: 0.55 }  
  }
];

async function loadOverlays() {
  const overlays = {};  

  for (const overlay of overlayFiles) {
    const response = await fetch(overlay.file);
    const data = await response.json();

    const layer = L.geoJSON(data, {
      style: overlay.style,
      interactive: overlay.clickable,
      onEachFeature: overlay.clickable ? onEachState : undefined
    });

    
    layer.eachLayer(function (shape) {
      shape.group = layer;
      shape.hoverStyle = overlay.hoverStyle;
      shape.selectedStyle = overlay.selectedStyle;
      if (overlay.clickable) {
        allShapes.push(shape);
      }
    });

    overlays[overlay.label] = layer;
  }


  L.control.layers(null, overlays, { collapsed: false }).addTo(map);
}

loadMap().catch(function (error) {
  console.error('Could not load the map data:', error);
  document.getElementById('info-placeholder').innerHTML =
    '<h2>Map data failed to load</h2><p>Open the site through a local server ' +
    '(for example VS Code\'s "Live Server" extension) instead of double-clicking index.html.</p>';
});
