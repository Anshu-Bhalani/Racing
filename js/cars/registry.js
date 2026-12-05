// Central car catalogue. Add new vehicles by creating a car folder and registering it here.
import ferrari from '../../cars/ferrari/config.js';
import porsche from '../../cars/porsche/config.js';

export const MODEL_INFO = {
  [ferrari.id]: ferrari,
  [porsche.id]: porsche
};
