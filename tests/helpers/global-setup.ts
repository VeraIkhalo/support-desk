import { MongoBinary } from "mongodb-memory-server-core";

export default async function setup() {
  await MongoBinary.getPath();
}
