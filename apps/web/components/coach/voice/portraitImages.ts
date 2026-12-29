// Next emits these URLs under /_next/static/media on the signed-in beta surface.
// Only the chooser and the selected puppet request the image data.
import AronBase from "../../../public/portraits/Aron-base.webp";
import AronFaces from "../../../public/portraits/Aron-faces.webp";
import AronThumb from "../../../public/portraits/Aron-thumb.webp";
import AyoBase from "../../../public/portraits/Ayo-base.webp";
import AyoFaces from "../../../public/portraits/Ayo-faces.webp";
import AyoThumb from "../../../public/portraits/Ayo-thumb.webp";
import BramBase from "../../../public/portraits/Bram-base.webp";
import BramFaces from "../../../public/portraits/Bram-faces.webp";
import BramThumb from "../../../public/portraits/Bram-thumb.webp";
import DaliaBase from "../../../public/portraits/Dalia-base.webp";
import DaliaFaces from "../../../public/portraits/Dalia-faces.webp";
import DaliaThumb from "../../../public/portraits/Dalia-thumb.webp";
import EmilBase from "../../../public/portraits/Emil-base.webp";
import EmilFaces from "../../../public/portraits/Emil-faces.webp";
import EmilThumb from "../../../public/portraits/Emil-thumb.webp";
import IdrisBase from "../../../public/portraits/Idris-base.webp";
import IdrisFaces from "../../../public/portraits/Idris-faces.webp";
import IdrisThumb from "../../../public/portraits/Idris-thumb.webp";
import JunoBase from "../../../public/portraits/Juno-base.webp";
import JunoFaces from "../../../public/portraits/Juno-faces.webp";
import JunoThumb from "../../../public/portraits/Juno-thumb.webp";
import LioraBase from "../../../public/portraits/Liora-base.webp";
import LioraFaces from "../../../public/portraits/Liora-faces.webp";
import LioraThumb from "../../../public/portraits/Liora-thumb.webp";
import MaritBase from "../../../public/portraits/Marit-base.webp";
import MaritFaces from "../../../public/portraits/Marit-faces.webp";
import MaritThumb from "../../../public/portraits/Marit-thumb.webp";
import NiloBase from "../../../public/portraits/Nilo-base.webp";
import NiloFaces from "../../../public/portraits/Nilo-faces.webp";
import NiloThumb from "../../../public/portraits/Nilo-thumb.webp";
import TamsinBase from "../../../public/portraits/Tamsin-base.webp";
import TamsinFaces from "../../../public/portraits/Tamsin-faces.webp";
import TamsinThumb from "../../../public/portraits/Tamsin-thumb.webp";
import TaviBase from "../../../public/portraits/Tavi-base.webp";
import TaviFaces from "../../../public/portraits/Tavi-faces.webp";
import TaviThumb from "../../../public/portraits/Tavi-thumb.webp";

export const pictures: Record<string, { base: string; faces: string; thumb: string }> = {
  Aron: { base: AronBase.src, faces: AronFaces.src, thumb: AronThumb.src },
  Ayo: { base: AyoBase.src, faces: AyoFaces.src, thumb: AyoThumb.src },
  Bram: { base: BramBase.src, faces: BramFaces.src, thumb: BramThumb.src },
  Dalia: { base: DaliaBase.src, faces: DaliaFaces.src, thumb: DaliaThumb.src },
  Emil: { base: EmilBase.src, faces: EmilFaces.src, thumb: EmilThumb.src },
  Idris: { base: IdrisBase.src, faces: IdrisFaces.src, thumb: IdrisThumb.src },
  Juno: { base: JunoBase.src, faces: JunoFaces.src, thumb: JunoThumb.src },
  Liora: { base: LioraBase.src, faces: LioraFaces.src, thumb: LioraThumb.src },
  Marit: { base: MaritBase.src, faces: MaritFaces.src, thumb: MaritThumb.src },
  Nilo: { base: NiloBase.src, faces: NiloFaces.src, thumb: NiloThumb.src },
  Tamsin: { base: TamsinBase.src, faces: TamsinFaces.src, thumb: TamsinThumb.src },
  Tavi: { base: TaviBase.src, faces: TaviFaces.src, thumb: TaviThumb.src },
};
