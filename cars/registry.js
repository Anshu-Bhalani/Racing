// Central car catalogue. Add new vehicles by creating a car folder and registering it here.
import ferrari from './ferrari/js/config.js';
import porsche from './porsche/js/config.js';

export const MODEL_INFO = {
  [ferrari.id]: ferrari,
  [porsche.id]: porsche
};
