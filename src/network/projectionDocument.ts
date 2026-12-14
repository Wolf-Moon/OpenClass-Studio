/** Local projection pages never receive host credentials or the HTML command bridge. */
export function projectionDocument(html: string, editing = false) {
  return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' data: blob:; style-src \'unsafe-inline\' data: blob:; img-src data: blob:; media-src '+(editing ? "'none'" : 'data: blob:')+'; font-src data:; connect-src data: blob:; frame-src data: blob:; form-action \'none\'; base-uri \'none\'"><meta name="viewport" content="width=device-width,initial-scale=1">'+html+'<style>html{overflow:auto!important}body{overflow:auto!important;max-height:none!important}</style>';
}
